use crate::state::ChannelParameters;

pub fn apply_mute_and_solo(
    buffer: &mut [f32],
    channel: &ChannelParameters,
    solo_active: bool,
) -> bool {
    let is_muted = channel.muted() || channel.group_muted() || (solo_active && !channel.solo());
    if is_muted {
        for sample in buffer.iter_mut() {
            *sample = 0.0;
        }
    }
    is_muted
}
