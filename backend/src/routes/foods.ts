import { Router } from 'express';
import { getSql } from '../db/index.js';
import { asyncHandler, AppError } from '../lib/errors.js';
import { getAuthenticatedUserId } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { foodItemSchema } from '../schemas/api.js';
import { getOrCreateProfile } from '../services/nutritionService.js';

export const foodsRouter = Router();

foodsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const favouritesOnly = req.query.favourites === 'true';

    const items = await sql`
      SELECT * FROM food_items
      WHERE (user_id IS NULL OR user_id = ${userId})
        ${q.length > 0 ? sql`AND name ILIKE ${`%${q}%`}` : sql``}
        ${favouritesOnly ? sql`AND is_favourite = true` : sql``}
      ORDER BY is_favourite DESC, name ASC
      LIMIT 100
    `;

    res.json({ foods: items });
  }),
);

foodsRouter.post(
  '/',
  validateBody(foodItemSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    await getOrCreateProfile(userId);
    const input = req.body as {
      name: string;
      brand?: string | null;
      servingSize: number;
      servingUnit: string;
      kcal: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
      fibreG: number;
      source: string;
      isFavourite?: boolean;
    };

    const [created] = await sql`
      INSERT INTO food_items (
        user_id, name, brand, serving_size, serving_unit,
        kcal, protein_g, carbs_g, fat_g, fibre_g, source, is_favourite
      ) VALUES (
        ${userId}, ${input.name}, ${input.brand ?? null}, ${input.servingSize}, ${input.servingUnit},
        ${input.kcal}, ${input.proteinG}, ${input.carbsG}, ${input.fatG}, ${input.fibreG},
        ${input.source}, ${input.isFavourite ?? false}
      )
      RETURNING *
    `;

    res.status(201).json({ food: created });
  }),
);

foodsRouter.patch(
  '/:id',
  validateBody(foodItemSchema.partial()),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';
    const [existing] = await sql<
      Array<{
        name: string;
        brand: string | null;
        servingSize: string;
        servingUnit: string;
        kcal: string;
        proteinG: string;
        carbsG: string;
        fatG: string;
        fibreG: string;
        source: string;
        isFavourite: boolean;
      }>
    >`SELECT * FROM food_items WHERE id = ${id} AND user_id = ${userId} LIMIT 1`;

    if (!existing) {
      throw new AppError(404, 'FOOD_NOT_FOUND', 'Custom food item not found.');
    }

    const input = req.body as Partial<{
      name: string;
      brand: string | null;
      servingSize: number;
      servingUnit: string;
      kcal: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
      fibreG: number;
      source: string;
      isFavourite: boolean;
    }>;

    const [updated] = await sql`
      UPDATE food_items SET
        name = ${input.name ?? existing.name},
        brand = ${input.brand !== undefined ? input.brand : existing.brand},
        serving_size = ${input.servingSize ?? existing.servingSize},
        serving_unit = ${input.servingUnit ?? existing.servingUnit},
        kcal = ${input.kcal ?? existing.kcal},
        protein_g = ${input.proteinG ?? existing.proteinG},
        carbs_g = ${input.carbsG ?? existing.carbsG},
        fat_g = ${input.fatG ?? existing.fatG},
        fibre_g = ${input.fibreG ?? existing.fibreG},
        source = ${input.source ?? existing.source},
        is_favourite = ${input.isFavourite !== undefined ? input.isFavourite : existing.isFavourite},
        updated_at = now()
      WHERE id = ${id} AND user_id = ${userId}
      RETURNING *
    `;

    res.json({ food: updated });
  }),
);

foodsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';
    const [deleted] = await sql<Array<{ id: string }>>`
      DELETE FROM food_items WHERE id = ${id} AND user_id = ${userId} RETURNING id
    `;

    if (!deleted) {
      throw new AppError(404, 'FOOD_NOT_FOUND', 'Custom food item not found.');
    }
    res.json({ deleted: true, id: deleted.id });
  }),
);
