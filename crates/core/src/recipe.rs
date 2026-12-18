//! Recipe nutrition: turns ingredient weights into per-100 g values for the
//! cooked dish.
//!
//! This is the Rust twin of `packages/catalog/src/recipe.ts`. Both are tested
//! against the same cases in `packages/catalog/test-vectors/recipe.json`, so
//! the Worker and the app always agree. See that TypeScript file for the rules.

use serde::{Deserialize, Serialize};

/// Nutrition per 100 g. Optional values are "unknown", not zero.
#[derive(Debug, Clone, Copy, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Nutrients {
    pub kcal: f64,
    pub protein_g: f64,
    pub carbs_g: f64,
    pub fat_g: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fibre_g: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sugar_g: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sodium_mg: Option<f64>,
}

/// One ingredient: its nutrition per 100 g and how many grams go in.
#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RecipeLine {
    pub per100g: Nutrients,
    pub grams: f64,
}

/// The finished dish.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RecipeResult {
    pub per100g: Nutrients,
    /// Sum of raw ingredient weights.
    pub raw_g: f64,
    /// Weight of the finished dish.
    pub yield_g: f64,
}

/// Why a recipe can't be computed. `code()` matches the TypeScript error codes.
#[derive(Debug, Clone, PartialEq)]
pub enum RecipeError {
    NoIngredients,
    /// Ingredient index whose grams aren't a positive number.
    InvalidGrams(usize),
    /// Ingredient index with a negative or non-finite nutrient value.
    InvalidNutrients(usize),
    InvalidYield,
    YieldExceedsRaw {
        yield_g: f64,
        raw_g: f64,
    },
}

impl RecipeError {
    pub fn code(&self) -> &'static str {
        match self {
            RecipeError::NoIngredients => "no-ingredients",
            RecipeError::InvalidGrams(_) => "invalid-grams",
            RecipeError::InvalidNutrients(_) => "invalid-nutrients",
            RecipeError::InvalidYield => "invalid-yield",
            RecipeError::YieldExceedsRaw { .. } => "yield-exceeds-raw",
        }
    }
}

impl std::fmt::Display for RecipeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            RecipeError::NoIngredients => write!(f, "a recipe needs at least one ingredient"),
            RecipeError::InvalidGrams(i) => {
                write!(f, "ingredient {i}: grams must be a positive number")
            }
            RecipeError::InvalidNutrients(i) => {
                write!(f, "ingredient {i}: nutrients must be non-negative numbers")
            }
            RecipeError::InvalidYield => write!(f, "cooked yield must be a positive number"),
            RecipeError::YieldExceedsRaw { yield_g, raw_g } => write!(
                f,
                "cooked yield {yield_g} g is more than the {raw_g} g of ingredients; \
                 list absorbed water as an ingredient"
            ),
        }
    }
}

impl std::error::Error for RecipeError {}

/// A usable amount: a real number that is zero or more.
fn is_amount(n: f64) -> bool {
    n.is_finite() && n >= 0.0
}

/// Rounds to `places` decimals, the same way as JavaScript's
/// `Math.round(n * 10 ** places) / 10 ** places` for non-negative numbers.
pub fn round_to(n: f64, places: i32) -> f64 {
    let factor = 10f64.powi(places);
    (n * factor).round() / factor
}

/// Running total for an optional nutrient: `None` once any ingredient lacks it.
fn add_optional(total: Option<f64>, value: Option<f64>, grams: f64) -> Option<f64> {
    match (total, value) {
        (Some(t), Some(v)) => Some(t + (v * grams) / 100.0),
        _ => None,
    }
}

/// Computes per-100 g nutrition of the cooked dish.
///
/// `cooked_yield_g` is the dish weight after cooking; `None` means "same as
/// the raw ingredients".
pub fn compute_recipe(
    lines: &[RecipeLine],
    cooked_yield_g: Option<f64>,
) -> Result<RecipeResult, RecipeError> {
    if lines.is_empty() {
        return Err(RecipeError::NoIngredients);
    }

    let mut total = Nutrients::default();
    // Optional totals start as "known zero" and become unknown if any line lacks them.
    let (mut fibre, mut sugar, mut sodium) = (Some(0.0), Some(0.0), Some(0.0));
    let mut raw_g = 0.0;

    for (i, line) in lines.iter().enumerate() {
        let n = &line.per100g;
        if !is_amount(line.grams) || line.grams == 0.0 {
            return Err(RecipeError::InvalidGrams(i));
        }
        let required = [n.kcal, n.protein_g, n.carbs_g, n.fat_g];
        let optional = [n.fibre_g, n.sugar_g, n.sodium_mg];
        if !required.into_iter().all(is_amount) || !optional.into_iter().flatten().all(is_amount) {
            return Err(RecipeError::InvalidNutrients(i));
        }
        total.kcal += (n.kcal * line.grams) / 100.0;
        total.protein_g += (n.protein_g * line.grams) / 100.0;
        total.carbs_g += (n.carbs_g * line.grams) / 100.0;
        total.fat_g += (n.fat_g * line.grams) / 100.0;
        fibre = add_optional(fibre, n.fibre_g, line.grams);
        sugar = add_optional(sugar, n.sugar_g, line.grams);
        sodium = add_optional(sodium, n.sodium_mg, line.grams);
        raw_g += line.grams;
    }

    let yield_g = cooked_yield_g.unwrap_or(raw_g);
    if !is_amount(yield_g) || yield_g == 0.0 {
        return Err(RecipeError::InvalidYield);
    }
    // Tiny slack for floating-point sums of decimal weights.
    if yield_g > raw_g + 1e-9 {
        return Err(RecipeError::YieldExceedsRaw { yield_g, raw_g });
    }

    let per100 = |t: f64, places: i32| round_to((t * 100.0) / yield_g, places);
    Ok(RecipeResult {
        per100g: Nutrients {
            kcal: per100(total.kcal, 1),
            protein_g: per100(total.protein_g, 2),
            carbs_g: per100(total.carbs_g, 2),
            fat_g: per100(total.fat_g, 2),
            fibre_g: fibre.map(|t| per100(t, 2)),
            sugar_g: sugar.map(|t| per100(t, 2)),
            sodium_mg: sodium.map(|t| per100(t, 1)),
        },
        raw_g,
        yield_g,
    })
}

/// Nutrition for `grams` of a food (e.g. one portion), rounded like per-100 g values.
pub fn nutrients_for_grams(per100g: &Nutrients, grams: f64) -> Result<Nutrients, RecipeError> {
    if !is_amount(grams) {
        return Err(RecipeError::InvalidGrams(0));
    }
    let scale = |v: f64, places: i32| round_to((v * grams) / 100.0, places);
    Ok(Nutrients {
        kcal: scale(per100g.kcal, 1),
        protein_g: scale(per100g.protein_g, 2),
        carbs_g: scale(per100g.carbs_g, 2),
        fat_g: scale(per100g.fat_g, 2),
        fibre_g: per100g.fibre_g.map(|v| scale(v, 2)),
        sugar_g: per100g.sugar_g.map(|v| scale(v, 2)),
        sodium_mg: per100g.sodium_mg.map(|v| scale(v, 1)),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Case {
        name: String,
        ingredients: Vec<RecipeLine>,
        cooked_yield_g: Option<f64>,
        expect: Option<RecipeResult>,
        error: Option<String>,
    }

    #[derive(Deserialize)]
    struct Vectors {
        cases: Vec<Case>,
    }

    /// The shared cases also run by the TypeScript tests.
    fn vectors() -> Vec<Case> {
        let json = include_str!("../../../packages/catalog/test-vectors/recipe.json");
        serde_json::from_str::<Vectors>(json)
            .expect("valid vector file")
            .cases
    }

    #[test]
    fn shared_vectors_match_exactly() {
        let cases = vectors();
        assert!(cases.len() >= 10, "vector file looks truncated");
        for case in cases {
            let got = compute_recipe(&case.ingredients, case.cooked_yield_g);
            match (&case.expect, &case.error) {
                (Some(want), None) => assert_eq!(got.as_ref(), Ok(want), "{}", case.name),
                (None, Some(code)) => {
                    let err = got.expect_err(&case.name);
                    assert_eq!(err.code(), code, "{}", case.name);
                    assert!(!err.to_string().is_empty());
                }
                _ => panic!("case {:?} needs exactly one of expect/error", case.name),
            }
        }
    }

    #[test]
    fn rejects_nan_and_infinity() {
        let water = Nutrients::default();
        let line = |grams| RecipeLine {
            per100g: water,
            grams,
        };
        assert_eq!(
            compute_recipe(&[line(f64::NAN)], None),
            Err(RecipeError::InvalidGrams(0))
        );
        let inf = RecipeLine {
            per100g: Nutrients {
                kcal: f64::INFINITY,
                ..water
            },
            grams: 1.0,
        };
        assert_eq!(
            compute_recipe(&[inf], None),
            Err(RecipeError::InvalidNutrients(0))
        );
        assert_eq!(
            compute_recipe(&[line(1.0)], Some(f64::NAN)),
            Err(RecipeError::InvalidYield)
        );
    }

    #[test]
    fn yield_error_explains_the_fix() {
        let line = RecipeLine {
            per100g: Nutrients::default(),
            grams: 100.0,
        };
        let err = compute_recipe(&[line], Some(150.0)).unwrap_err();
        assert!(
            err.to_string()
                .contains("list absorbed water as an ingredient")
        );
    }

    #[test]
    fn portion_scaling_matches_typescript() {
        let per100 = Nutrients {
            kcal: 183.0,
            protein_g: 2.98,
            carbs_g: 38.87,
            fat_g: 0.71,
            sodium_mg: Some(292.7),
            ..Nutrients::default()
        };
        let got = nutrients_for_grams(&per100, 120.0).unwrap();
        assert_eq!(got.kcal, 219.6);
        assert_eq!(got.protein_g, 3.58);
        assert_eq!(got.carbs_g, 46.64);
        assert_eq!(got.fat_g, 0.85);
        assert_eq!(got.sodium_mg, Some(351.2));
        assert_eq!(got.fibre_g, None);
        assert!(nutrients_for_grams(&per100, -1.0).is_err());
    }

    #[test]
    fn serialises_with_camel_case_and_omits_unknowns() {
        let json = serde_json::to_string(&Nutrients {
            kcal: 1.0,
            ..Nutrients::default()
        })
        .unwrap();
        assert_eq!(
            json,
            r#"{"kcal":1.0,"proteinG":0.0,"carbsG":0.0,"fatG":0.0}"#
        );
    }
}
