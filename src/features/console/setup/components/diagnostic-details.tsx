import { clockTime, type DiagnosticsState } from "@/features/audio-devices/diagnostics";

export function EventHistory({ state }: { state: DiagnosticsState }) {
  return (
    <section className="diagnostic-detail" aria-label="Recent events">
      <h3>Recent events</h3>
      <p>
        Up to 24 changes from this session. Times show when the app detected each change. The view
        refreshes about every two seconds while visible.
      </p>
      {state.events.length ? (
        <ol>
          {state.events.map((event, i) => (
            <li key={event.at + "-" + i} data-kind={event.kind}>
              <time>{clockTime(event.at)}</time>
              <strong>{event.path}</strong>
              <span>{event.message}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p>
          No device changes or interruptions observed. Use Mark now after connecting your devices to
          start a fresh check.
        </p>
      )}
    </section>
  );
}

export function Guide() {
  return (
    <section className="diagnostic-detail" aria-label="Reading diagnostics">
      <h3>Reading diagnostics</h3>
      <p>
        Once the devices settle, choose Mark now. Move faders and listen for gaps. Watch for new
        counts. Session keeps the totals from launch.
      </p>
      <h4>Rate and buffer</h4>
      <p>
        Matched means the device and engine use the same sample rate. Conversion starts
        automatically when rates differ. Live input and Monitor also correct for small clock
        differences.
      </p>
      <p>
        Buffer shows how many milliseconds of audio are waiting to play. The center line marks
        the target. Small changes are normal. Program reads directly from the mixer, so it needs
        no extra buffer. Devices and processing still add delay.
      </p>
      <h4>Output channels</h4>
      <p>
        Stereo uses outputs 1 and 2. Extra channels stay silent. A one-channel device receives the
        average of left and right. The I/O meters show both sides before this mono sum and before
        the device volume control.
      </p>
      <h4>Dropped frames and underruns</h4>
      <p>
        When the buffer gets too full, the mixer drops frames. An underrun means the buffer ran
        empty during playback. Filling it at startup adds no underruns.
      </p>
      <p>
        Input losses can affect the mix. Raw recording has its own buffer. Monitor losses affect
        headphone listening only.
      </p>
      <h4>Overloads and stream errors</h4>
      <p>
        Overloads count missed deadlines reported by each stream. A shared device may report the
        same event on both paths. You may hear a gap. The stream can keep running. Check CPU load
        and listen at the destination.
      </p>
      <p>
        Dashes mark counters that do not apply to a path. Stream errors count device faults that
        require recovery.
      </p>
    </section>
  );
}
