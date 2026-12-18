//! Strength-training estimates.

/// Estimated one-rep max using the Epley formula: `w × (1 + reps / 30)`.
///
/// Returns `weight` unchanged for a single rep and `0.0` for zero reps.
pub fn epley_1rm(weight: f64, reps: u32) -> f64 {
    match reps {
        0 => 0.0,
        1 => weight,
        r => weight * (1.0 + f64::from(r) / 30.0),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn single_rep_is_the_weight() {
        assert_eq!(epley_1rm(100.0, 1), 100.0);
    }

    #[test]
    fn zero_reps_is_zero() {
        assert_eq!(epley_1rm(100.0, 0), 0.0);
    }

    #[test]
    fn ten_reps_at_60kg() {
        assert!((epley_1rm(60.0, 10) - 80.0).abs() < 1e-9);
    }
}
