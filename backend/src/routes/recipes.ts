import { Router } from 'express';
import { getSql } from '../db/index.js';
import { asyncHandler, AppError } from '../lib/errors.js';
import { getAuthenticatedUserId } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recipeSchema } from '../schemas/api.js';
import { scaleMacros, sumMacros } from '../domain/calculations.js';
import { getOrCreateProfile } from '../services/nutritionService.js';

export const recipesRouter = Router();

async function computeRecipeNutrition(
  userId: string,
  ingredients: Array<{ foodItemId: string; quantity: number; unit: string }>,
  servings: number,
) {
  const sql = getSql();
  const foodIds = Array.from(new Set(ingredients.map((i) => i.foodItemId)));
  const foods = await sql<
    Array<{
      id: string;
      kcal: string;
      proteinG: string;
      carbsG: string;
      fatG: string;
      fibreG: string;
    }>
  >`
    SELECT id, kcal, protein_g, carbs_g, fat_g, fibre_g
    FROM food_items
    WHERE id = ANY(${foodIds}::uuid[]) AND (user_id IS NULL OR user_id = ${userId})
  `;
  const foodMap = new Map(foods.map((f) => [f.id, f]));

  const scaled = ingredients.map((ing) => {
    const f = foodMap.get(ing.foodItemId);
    if (!f) {
      throw new AppError(400, 'INVALID_INGREDIENT', `Food item ${ing.foodItemId} not found.`);
    }
    return scaleMacros(
      {
        kcal: Number(f.kcal),
        protein_g: Number(f.proteinG),
        carbs_g: Number(f.carbsG),
        fat_g: Number(f.fatG),
        fibre_g: Number(f.fibreG),
      },
      ing.quantity,
    );
  });

  const totals = sumMacros(scaled);
  return scaleMacros(totals, 1 / Math.max(0.1, servings));
}

recipesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const list = await sql<Array<{ id: string } & Record<string, unknown>>>`
      SELECT * FROM recipes WHERE user_id = ${userId} ORDER BY updated_at DESC
    `;

    const ids = list.map((r) => r.id);
    type RecipeIngRow = { recipeId: string } & Record<string, unknown>;
    const ings: RecipeIngRow[] =
      ids.length > 0
        ? await sql<RecipeIngRow[]>`
            SELECT * FROM recipe_ingredients WHERE recipe_id = ANY(${ids}::uuid[])
          `
        : [];

    const byRecipe = new Map<string, RecipeIngRow[]>();
    for (const ing of ings) {
      const arr = byRecipe.get(ing.recipeId) ?? [];
      arr.push(ing);
      byRecipe.set(ing.recipeId, arr);
    }

    res.json({
      recipes: list.map((r) => ({
        ...r,
        ingredients: byRecipe.get(r.id) ?? [],
      })),
    });
  }),
);

recipesRouter.post(
  '/',
  validateBody(recipeSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    await getOrCreateProfile(userId);
    const input = req.body as {
      name: string;
      servings: number;
      instructions?: string | null;
      ingredients: Array<{ foodItemId: string; quantity: number; unit: string }>;
    };

    const perServing = await computeRecipeNutrition(userId, input.ingredients, input.servings);

    const created = await sql.begin(async (tx) => {
      const [recipe] = await tx<Array<{ id: string } & Record<string, unknown>>>`
        INSERT INTO recipes (
          user_id, name, servings, instructions,
          kcal_per_serving, protein_per_serving, carbs_per_serving, fat_per_serving, fibre_per_serving
        ) VALUES (
          ${userId}, ${input.name}, ${input.servings}, ${input.instructions ?? null},
          ${perServing.kcal}, ${perServing.protein_g}, ${perServing.carbs_g}, ${perServing.fat_g}, ${perServing.fibre_g}
        )
        RETURNING *
      `;
      if (!recipe) throw new AppError(500, 'RECIPE_SAVE_FAILED', 'Could not create recipe.');

      const insertedIngs = [];
      for (const i of input.ingredients) {
        const [ing] = await tx`
          INSERT INTO recipe_ingredients (recipe_id, food_item_id, quantity, unit)
          VALUES (${recipe.id}, ${i.foodItemId}, ${i.quantity}, ${i.unit})
          RETURNING *
        `;
        insertedIngs.push(ing);
      }

      return { ...recipe, ingredients: insertedIngs };
    });

    res.status(201).json({ recipe: created });
  }),
);

recipesRouter.patch(
  '/:id',
  validateBody(recipeSchema.partial()),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';
    const [existing] = await sql<
      Array<{
        id: string;
        name: string;
        servings: string;
        instructions: string | null;
        kcalPerServing: string;
        proteinPerServing: string;
        carbsPerServing: string;
        fatPerServing: string;
        fibrePerServing: string;
      }>
    >`SELECT * FROM recipes WHERE id = ${id} AND user_id = ${userId} LIMIT 1`;

    if (!existing) {
      throw new AppError(404, 'RECIPE_NOT_FOUND', 'Recipe not found.');
    }

    const input = req.body as Partial<{
      name: string;
      servings: number;
      instructions: string | null;
      ingredients: Array<{ foodItemId: string; quantity: number; unit: string }>;
    }>;

    const servings = input.servings ?? Number(existing.servings);
    const perServing = input.ingredients
      ? await computeRecipeNutrition(userId, input.ingredients, servings)
      : {
          kcal: Number(existing.kcalPerServing),
          protein_g: Number(existing.proteinPerServing),
          carbs_g: Number(existing.carbsPerServing),
          fat_g: Number(existing.fatPerServing),
          fibre_g: Number(existing.fibrePerServing),
        };

    const updated = await sql.begin(async (tx) => {
      if (input.ingredients) {
        await tx`DELETE FROM recipe_ingredients WHERE recipe_id = ${id}`;
        for (const i of input.ingredients) {
          await tx`
            INSERT INTO recipe_ingredients (recipe_id, food_item_id, quantity, unit)
            VALUES (${id}, ${i.foodItemId}, ${i.quantity}, ${i.unit})
          `;
        }
      }

      const [row] = await tx`
        UPDATE recipes SET
          name = ${input.name ?? existing.name},
          servings = ${servings},
          instructions = ${input.instructions !== undefined ? input.instructions : existing.instructions},
          kcal_per_serving = ${perServing.kcal},
          protein_per_serving = ${perServing.protein_g},
          carbs_per_serving = ${perServing.carbs_g},
          fat_per_serving = ${perServing.fat_g},
          fibre_per_serving = ${perServing.fibre_g},
          updated_at = now()
        WHERE id = ${id} AND user_id = ${userId}
        RETURNING *
      `;
      return row;
    });

    res.json({ recipe: updated });
  }),
);

recipesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';
    const [deleted] = await sql<Array<{ id: string }>>`
      DELETE FROM recipes WHERE id = ${id} AND user_id = ${userId} RETURNING id
    `;
    if (!deleted) {
      throw new AppError(404, 'RECIPE_NOT_FOUND', 'Recipe not found.');
    }
    res.json({ deleted: true, id: deleted.id });
  }),
);
