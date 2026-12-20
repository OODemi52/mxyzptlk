use std::fs::{File, OpenOptions};
use std::io::{self, BufWriter, Read, Seek, SeekFrom, Write};
use std::path::Path;

pub const HEADER_SIZE: u64 = 58;
pub const MAX_MONO_FRAMES: u64 = (u32::MAX as u64 - HEADER_SIZE + 8) / 4;

/// Mono/stereo IEEE-float WAVE, with fmt extension and fact chunk. No clipping
/// or quantization is applied to the source samples. See Microsoft's WAVEFORMATEX
/// specification: https://learn.microsoft.com/windows/win32/api/mmreg/ns-mmreg-waveformatex
pub struct WaveWriter {
    file: BufWriter<File>,
    channels: u16,
    frames: u64,
}

impl WaveWriter {
    pub fn create(path: &Path, sample_rate: u32, channels: u16) -> io::Result<Self> {
        if !(1..=2).contains(&channels) || !(8_000..=384_000).contains(&sample_rate) {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "unsupported recording format",
            ));
        }
        let mut file = BufWriter::with_capacity(
            64 * 1024,
            OpenOptions::new()
                .write(true)
                .read(true)
                .create_new(true)
                .open(path)?,
        );
        file.write_all(b"RIFF")?;
        file.write_all(&50_u32.to_le_bytes())?;
        file.write_all(b"WAVEfmt ")?;
        file.write_all(&18_u32.to_le_bytes())?;
        file.write_all(&3_u16.to_le_bytes())?;
        file.write_all(&channels.to_le_bytes())?;
        file.write_all(&sample_rate.to_le_bytes())?;
        file.write_all(&(sample_rate * channels as u32 * 4).to_le_bytes())?;
        file.write_all(&(channels * 4).to_le_bytes())?;
        file.write_all(&32_u16.to_le_bytes())?;
        file.write_all(&0_u16.to_le_bytes())?;
        file.write_all(b"fact")?;
        file.write_all(&4_u32.to_le_bytes())?;
        file.write_all(&0_u32.to_le_bytes())?;
        file.write_all(b"data")?;
        file.write_all(&0_u32.to_le_bytes())?;
        file.flush()?;
        Ok(Self {
            file,
            channels,
            frames: 0,
        })
    }

    pub fn write_bytes(&mut self, bytes: &[u8]) -> io::Result<()> {
        let width = self.channels as usize * 4;
        if !bytes.len().is_multiple_of(width)
            || self.frames + (bytes.len() / width) as u64 > MAX_MONO_FRAMES / self.channels as u64
        {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "WAVE segment exceeds its frame limit",
            ));
        }
        self.file.write_all(bytes)?;
        self.frames += (bytes.len() / width) as u64;
        Ok(())
    }

    pub fn checkpoint(&mut self) -> io::Result<()> {
        self.file.flush()?;
        write_lengths(self.file.get_mut(), self.frames, self.channels)?;
        self.file.get_ref().sync_data()
    }

    #[cfg(test)]
    pub(super) fn read_only_for_test(path: &Path, channels: u16) -> io::Result<Self> {
        Ok(Self {
            file: BufWriter::new(File::open(path)?),
            channels,
            frames: 0,
        })
    }
}

fn write_lengths(file: &mut File, frames: u64, channels: u16) -> io::Result<()> {
    let bytes = frames
        .checked_mul(channels as u64 * 4)
        .filter(|bytes| *bytes <= u32::MAX as u64 - 50)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "WAVE file is too large"))?
        as u32;
    file.seek(SeekFrom::Start(4))?;
    file.write_all(&(bytes + 50).to_le_bytes())?;
    file.seek(SeekFrom::Start(46))?;
    file.write_all(&(frames as u32).to_le_bytes())?;
    file.seek(SeekFrom::Start(54))?;
    file.write_all(&bytes.to_le_bytes())?;
    file.seek(SeekFrom::End(0))?;
    Ok(())
}

/// Read only our own narrowly defined session format; refuse arbitrary paths or
/// malformed headers rather than guessing at a layout.
pub fn read_header(file: &mut File) -> io::Result<(u32, u16, u64)> {
    file.seek(SeekFrom::Start(0))?;
    let mut header = [0_u8; HEADER_SIZE as usize];
    file.read_exact(&mut header)?;
    if &header[0..4] != b"RIFF"
        || &header[8..16] != b"WAVEfmt "
        || u32::from_le_bytes(header[16..20].try_into().unwrap()) != 18
        || u16::from_le_bytes(header[20..22].try_into().unwrap()) != 3
        || u16::from_le_bytes(header[34..36].try_into().unwrap()) != 32
        || &header[38..42] != b"fact"
        || &header[50..54] != b"data"
    {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "unsupported session WAVE format",
        ));
    }
    let rate = u32::from_le_bytes(header[24..28].try_into().unwrap());
    let channels = u16::from_le_bytes(header[22..24].try_into().unwrap());
    if !(1..=2).contains(&channels)
        || !(8_000..=384_000).contains(&rate)
        || u32::from_le_bytes(header[28..32].try_into().unwrap()) != rate * channels as u32 * 4
        || u16::from_le_bytes(header[32..34].try_into().unwrap()) != channels * 4
        || u16::from_le_bytes(header[36..38].try_into().unwrap()) != 0
        || u32::from_le_bytes(header[42..46].try_into().unwrap()) != 4
    {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "invalid WAVE format",
        ));
    }
    let bytes = file.metadata()?.len().saturating_sub(HEADER_SIZE);
    if bytes > u32::MAX as u64 - 50 {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "WAVE segment exceeds its size limit",
        ));
    }
    Ok((rate, channels, bytes / (channels as u64 * 4)))
}

/// Repair only the header of a stopped/interrupted capture. Keep all original
/// audio bytes, including a partial trailing sample, for possible recovery.
pub fn repair(path: &Path) -> io::Result<u64> {
    let mut file = OpenOptions::new().read(true).write(true).open(path)?;
    let (_, channels, frames) = read_header(&mut file)?;
    write_lengths(&mut file, frames, channels)?;
    file.sync_all()?;
    Ok(frames)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(0);
    fn path() -> std::path::PathBuf {
        std::env::temp_dir().join(format!(
            "mxyzptlk-wave-{}-{}.wav",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ))
    }

    #[test]
    fn float_round_trip_preserves_headroom_and_lengths() {
        let path = path();
        let mut wave = WaveWriter::create(&path, 48_000, 1).unwrap();
        let values: [f32; 4] = [0.0, 1.5, -2.0, 0.125];
        for value in values {
            wave.write_bytes(&value.to_le_bytes()).unwrap();
        }
        wave.checkpoint().unwrap();
        drop(wave);
        let mut file = File::open(&path).unwrap();
        assert_eq!(read_header(&mut file).unwrap(), (48_000, 1, 4));
        for expected in values {
            let mut bytes = [0; 4];
            file.read_exact(&mut bytes).unwrap();
            assert_eq!(f32::from_le_bytes(bytes), expected);
        }
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn interrupted_header_can_be_repaired_without_changing_samples() {
        let path = path();
        let mut wave = WaveWriter::create(&path, 48_000, 1).unwrap();
        wave.write_bytes(&0.75_f32.to_le_bytes()).unwrap();
        drop(wave);
        assert_eq!(repair(&path).unwrap(), 1);
        let bytes = std::fs::read(&path).unwrap();
        assert_eq!(u32::from_le_bytes(bytes[54..58].try_into().unwrap()), 4);
        assert_eq!(&bytes[58..], &0.75_f32.to_le_bytes());
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn recording_never_overwrites_an_existing_track() {
        let path = path();
        drop(WaveWriter::create(&path, 48_000, 1).unwrap());
        assert!(WaveWriter::create(&path, 48_000, 1).is_err());
        std::fs::remove_file(path).unwrap();
    }
}
