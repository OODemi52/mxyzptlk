/// Implementation of Biquadratic filter in Direct Form II (transposed).
///
///  y  = b0*x + z1
///
/// z1 = b1*x + z2 - a1*y
///
/// z2 = b2*x - a2*y
///
/// *Note: Coefficients are normalized so a0 = 1.0.*
/// https://en.wikipedia.org/wiki/Digital_biquad_filter
pub struct Biquad {
    // a0 is normalized to 1.0, so it is not stored.
    a1: f32,
    a2: f32,
    b0: f32,
    b1: f32,
    b2: f32,
    z1: f32,
    z2: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct BiquadCoefficients {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
}

impl Biquad {
    pub fn new() -> Self {
        Self {
            a1: 0.0,
            a2: 0.0,
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            z1: 0.0,
            z2: 0.0,
        }
    }

    pub fn set_coefficients(&mut self, coefficients: BiquadCoefficients) {
        self.b0 = coefficients.b0;
        self.b1 = coefficients.b1;
        self.b2 = coefficients.b2;
        self.a1 = coefficients.a1;
        self.a2 = coefficients.a2;
    }

    pub fn reset(&mut self) {
        self.z1 = 0.0;

        self.z2 = 0.0;
    }

    pub fn process_sample(&mut self, x: f32) -> f32 {
        let y = (self.b0 * x) + self.z1;

        self.z1 = (self.b1 * x) + self.z2 - (self.a1 * y);

        self.z2 = (self.b2 * x) - (self.a2 * y);

        y
    }
}

impl Default for Biquad {
    fn default() -> Self {
        Self::new()
    }
}

impl BiquadCoefficients {
    pub fn new(b0: f32, b1: f32, b2: f32, a1: f32, a2: f32) -> Self {
        Self { b0, b1, b2, a1, a2 }
    }
}
