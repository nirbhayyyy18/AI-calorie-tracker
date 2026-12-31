import { Router } from 'express';
import { getSql, type DbClient } from '../db/index.js';
import { asyncHandler, AppError } from '../lib/errors.js';
import { getAuthenticatedUserId } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { confirmMealSchema, createMealSchema, updateMealSchema } from '../schemas/api.js';
import { sumMacros } from '../domain/calculations.js';
import { rebuildDailySummary } from '../services/dailySummaryService.js';
import { getOrCreateProfile } from '../services/nutritionService.js';
import { isValidDateString, toLocalDateString } from '../lib/date.js';

export const mealsRouter = Router();

interface MealItemInput {
  foodItemId?: string | null;
  foodNameSnapshot: string;
  quantity: number;
  unit: string;
  preparationMethod?: string | null;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  estimateMetadata?: Record<string, unknown> | null;
}

const toDateStr = (d: unknown) =>
  d instanceof Date ? d.toISOString().slice(0, 10) : String(d);

mealsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const profile = await getOrCreateProfile(userId);
    const dateParam =
      typeof req.query.date === 'string' && isValidDateString(req.query.date)
        ? req.query.date
        : toLocalDateString(new Date(), profile.timezone);

    const rows = await sql<Array<{ id: string } & Record<string, unknown>>>`
      SELECT * FROM meals
      WHERE user_id = ${userId} AND local_date = ${dateParam}
      ORDER BY logged_at ASC
    `;

    const ids = rows.map((r) => r.id);
    type MealItemMapRow = { mealId: string } & Record<string, unknown>;
    const items: MealItemMapRow[] =
      ids.length > 0
        ? await sql<MealItemMapRow[]>`
            SELECT * FROM meal_items WHERE meal_id = ANY(${ids}::uuid[])
          `
        : [];
    const byMeal = new Map<string, MealItemMapRow[]>();
    for (const item of items) {
      const list = byMeal.get(item.mealId) ?? [];
      list.push(item);
      byMeal.set(item.mealId, list);
    }

    res.json({
      localDate: dateParam,
      meals: rows.map((m) => ({ ...m, items: byMeal.get(m.id) ?? [] })),
    });
  }),
);

mealsRouter.post(
  '/',
  validateBody(createMealSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    await getOrCreateProfile(userId);

    const input = req.body as {
      localDate: string;
      loggedAt?: string;
      mealType: string;
      inputMethod: string;
      note?: string | null;
      status: 'draft' | 'confirmed';
      idempotencyKey?: string;
      photoPath?: string | null;
      items: MealItemInput[];
    };

    if (input.idempotencyKey) {
      const [existing] = await sql<Array<{ id: string } & Record<string, unknown>>>`
        SELECT * FROM meals
        WHERE user_id = ${userId} AND idempotency_key = ${input.idempotencyKey}
        LIMIT 1
      `;
      if (existing) {
        const items = await sql`SELECT * FROM meal_items WHERE meal_id = ${existing.id}`;
        res.status(200).json({ meal: { ...existing, items }, deduplicated: true });
        return;
      }
    }

    const totals = sumMacros(
      input.items.map((i) => ({
        kcal: i.kcal,
        protein_g: i.proteinG,
        carbs_g: i.carbsG,
        fat_g: i.fatG,
        fibre_g: i.fibreG,
      })),
    );

    const created = await sql.begin(async (tx) => {
      const [meal] = await tx<Array<{ id: string } & Record<string, unknown>>>`
        INSERT INTO meals (
          user_id, local_date, logged_at, meal_type, input_method, note, status,
          idempotency_key, photo_path,
          total_kcal, total_protein_g, total_carbs_g, total_fat_g, total_fibre_g
        ) VALUES (
          ${userId}, ${input.localDate}, ${input.loggedAt ? new Date(input.loggedAt) : new Date()},
          ${input.mealType}, ${input.inputMethod}, ${input.note ?? null}, ${input.status},
          ${input.idempotencyKey ?? null}, ${input.photoPath ?? null},
          ${totals.kcal}, ${totals.protein_g}, ${totals.carbs_g}, ${totals.fat_g}, ${totals.fibre_g}
        )
        RETURNING *
      `;
      if (!meal) throw new AppError(500, 'MEAL_SAVE_FAILED', 'Could not save meal.');

      const insertedItems = [];
      for (const i of input.items) {
        const [item] = await tx`
          INSERT INTO meal_items (
            meal_id, food_item_id, food_name_snapshot, quantity, unit, preparation_method,
            kcal, protein_g, carbs_g, fat_g, fibre_g, estimate_metadata
          ) VALUES (
            ${meal.id}, ${i.foodItemId ?? null}, ${i.foodNameSnapshot}, ${i.quantity}, ${i.unit},
            ${i.preparationMethod ?? null}, ${i.kcal}, ${i.proteinG}, ${i.carbsG},
            ${i.fatG}, ${i.fibreG}, ${i.estimateMetadata ? JSON.stringify(i.estimateMetadata) : null}::jsonb
          )
          RETURNING *
        `;
        insertedItems.push(item);
      }

      if (input.status === 'confirmed') {
        await rebuildDailySummary(userId, input.localDate, tx as unknown as DbClient);
      }

      return { ...meal, items: insertedItems };
    });

    res.status(201).json({ meal: created });
  }),
);

mealsRouter.post(
  '/:id/confirm',
  validateBody(confirmMealSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';
    const input = req.body as {
      idempotencyKey?: string;
      items?: MealItemInput[];
      mealType?: string;
      localDate?: string;
      note?: string | null;
    };

    const result = await sql.begin(async (tx) => {
      const [meal] = await tx<
        Array<{
          id: string;
          status: string;
          localDate: string;
          mealType: string;
          note: string | null;
          idempotencyKey: string | null;
        }>
      >`SELECT * FROM meals WHERE id = ${id} AND user_id = ${userId} LIMIT 1`;

      if (!meal) throw new AppError(404, 'MEAL_NOT_FOUND', 'Meal not found.');

      if (meal.status === 'confirmed') {
        const currentItems = await tx`SELECT * FROM meal_items WHERE meal_id = ${meal.id}`;
        return { meal: { ...meal, items: currentItems }, alreadyConfirmed: true };
      }

      const oldDate = toDateStr(meal.localDate);
      const targetDate = input.localDate ?? oldDate;

      type MealMacroRow = { kcal: string; proteinG: string; carbsG: string; fatG: string; fibreG: string };
      let itemsToPersist: MealMacroRow[] = await tx<MealMacroRow[]>`
        SELECT * FROM meal_items WHERE meal_id = ${meal.id}
      `;

      if (input.items) {
        await tx`DELETE FROM meal_items WHERE meal_id = ${meal.id}`;
        const inserted: MealMacroRow[] = [];
        for (const i of input.items) {
          const [row] = await tx<MealMacroRow[]>`
            INSERT INTO meal_items (
              meal_id, food_item_id, food_name_snapshot, quantity, unit, preparation_method,
              kcal, protein_g, carbs_g, fat_g, fibre_g, estimate_metadata
            ) VALUES (
              ${meal.id}, ${i.foodItemId ?? null}, ${i.foodNameSnapshot}, ${i.quantity}, ${i.unit},
              ${i.preparationMethod ?? null}, ${i.kcal}, ${i.proteinG}, ${i.carbsG},
              ${i.fatG}, ${i.fibreG}, ${i.estimateMetadata ? JSON.stringify(i.estimateMetadata) : null}::jsonb
            )
            RETURNING *
          `;
          if (row) inserted.push(row);
        }
        itemsToPersist = inserted;
      }

      const totals = sumMacros(
        itemsToPersist.map((i) => ({
          kcal: Number(i.kcal),
          protein_g: Number(i.proteinG),
          carbs_g: Number(i.carbsG),
          fat_g: Number(i.fatG),
          fibre_g: Number(i.fibreG),
        })),
      );

      const [updated] = await tx`
        UPDATE meals SET
          status = 'confirmed',
          local_date = ${targetDate},
          meal_type = ${input.mealType ?? meal.mealType},
          note = ${input.note !== undefined ? input.note : meal.note},
          idempotency_key = ${input.idempotencyKey ?? meal.idempotencyKey},
          total_kcal = ${totals.kcal},
          total_protein_g = ${totals.protein_g},
          total_carbs_g = ${totals.carbs_g},
          total_fat_g = ${totals.fat_g},
          total_fibre_g = ${totals.fibre_g},
          updated_at = now()
        WHERE id = ${meal.id} AND user_id = ${userId}
        RETURNING *
      `;

      await rebuildDailySummary(userId, targetDate, tx as unknown as DbClient);
      if (targetDate !== oldDate) {
        await rebuildDailySummary(userId, oldDate, tx as unknown as DbClient);
      }

      return { meal: { ...updated, items: itemsToPersist }, alreadyConfirmed: false };
    });

    res.json(result);
  }),
);

mealsRouter.patch(
  '/:id',
  validateBody(updateMealSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';
    const input = req.body as {
      localDate?: string;
      loggedAt?: string;
      mealType?: string;
      note?: string | null;
      items?: MealItemInput[];
    };

    const updatedMeal = await sql.begin(async (tx) => {
      const [existing] = await tx<
        Array<{
          id: string;
          localDate: string;
          loggedAt: string;
          mealType: string;
          note: string | null;
        }>
      >`SELECT * FROM meals WHERE id = ${id} AND user_id = ${userId} LIMIT 1`;

      if (!existing) throw new AppError(404, 'MEAL_NOT_FOUND', 'Meal not found.');

      const oldDate = toDateStr(existing.localDate);
      const newDate = input.localDate ?? oldDate;

      type MealMacroRow = { kcal: string; proteinG: string; carbsG: string; fatG: string; fibreG: string };
      let items: MealMacroRow[] = await tx<MealMacroRow[]>`
        SELECT * FROM meal_items WHERE meal_id = ${id}
      `;

      if (input.items) {
        await tx`DELETE FROM meal_items WHERE meal_id = ${id}`;
        const inserted: MealMacroRow[] = [];
        for (const i of input.items) {
          const [row] = await tx<MealMacroRow[]>`
            INSERT INTO meal_items (
              meal_id, food_item_id, food_name_snapshot, quantity, unit, preparation_method,
              kcal, protein_g, carbs_g, fat_g, fibre_g, estimate_metadata
            ) VALUES (
              ${id}, ${i.foodItemId ?? null}, ${i.foodNameSnapshot}, ${i.quantity}, ${i.unit},
              ${i.preparationMethod ?? null}, ${i.kcal}, ${i.proteinG}, ${i.carbsG},
              ${i.fatG}, ${i.fibreG}, ${i.estimateMetadata ? JSON.stringify(i.estimateMetadata) : null}::jsonb
            )
            RETURNING *
          `;
          if (row) inserted.push(row);
        }
        items = inserted;
      }

      const totals = sumMacros(
        items.map((i) => ({
          kcal: Number(i.kcal),
          protein_g: Number(i.proteinG),
          carbs_g: Number(i.carbsG),
          fat_g: Number(i.fatG),
          fibre_g: Number(i.fibreG),
        })),
      );

      const [updated] = await tx`
        UPDATE meals SET
          local_date = ${newDate},
          logged_at = ${input.loggedAt ? new Date(input.loggedAt) : existing.loggedAt},
          meal_type = ${input.mealType ?? existing.mealType},
          note = ${input.note !== undefined ? input.note : existing.note},
          total_kcal = ${totals.kcal},
          total_protein_g = ${totals.protein_g},
          total_carbs_g = ${totals.carbs_g},
          total_fat_g = ${totals.fat_g},
          total_fibre_g = ${totals.fibre_g},
          updated_at = now()
        WHERE id = ${id} AND user_id = ${userId}
        RETURNING *
      `;

      await rebuildDailySummary(userId, newDate, tx as unknown as DbClient);
      if (oldDate !== newDate) {
        await rebuildDailySummary(userId, oldDate, tx as unknown as DbClient);
      }

      return { ...updated, items };
    });

    res.json({ meal: updatedMeal });
  }),
);

mealsRouter.post(
  '/:id/duplicate',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';
    const profile = await getOrCreateProfile(userId);
    const targetDate =
      typeof req.body?.localDate === 'string' && isValidDateString(req.body.localDate)
        ? req.body.localDate
        : toLocalDateString(new Date(), profile.timezone);

    const duplicated = await sql.begin(async (tx) => {
      const [original] = await tx<
        Array<{
          id: string;
          mealType: string;
          note: string | null;
          totalKcal: string;
          totalProteinG: string;
          totalCarbsG: string;
          totalFatG: string;
          totalFibreG: string;
        }>
      >`SELECT * FROM meals WHERE id = ${id} AND user_id = ${userId} LIMIT 1`;

      if (!original) throw new AppError(404, 'MEAL_NOT_FOUND', 'Meal not found.');

      const origItems = await tx<
        Array<{
          foodItemId: string | null;
          foodNameSnapshot: string;
          quantity: string;
          unit: string;
          preparationMethod: string | null;
          kcal: string;
          proteinG: string;
          carbsG: string;
          fatG: string;
          fibreG: string;
          estimateMetadata: Record<string, unknown> | null;
        }>
      >`SELECT * FROM meal_items WHERE meal_id = ${original.id}`;

      const [copy] = await tx<Array<{ id: string } & Record<string, unknown>>>`
        INSERT INTO meals (
          user_id, local_date, logged_at, meal_type, input_method, note, status,
          total_kcal, total_protein_g, total_carbs_g, total_fat_g, total_fibre_g
        ) VALUES (
          ${userId}, ${targetDate}, now(),
          ${typeof req.body?.mealType === 'string' ? req.body.mealType : original.mealType},
          'duplicate', ${original.note}, 'confirmed',
          ${original.totalKcal}, ${original.totalProteinG}, ${original.totalCarbsG},
          ${original.totalFatG}, ${original.totalFibreG}
        )
        RETURNING *
      `;
      if (!copy) throw new AppError(500, 'DUPLICATE_FAILED', 'Could not duplicate meal.');

      const copyItems = [];
      for (const i of origItems) {
        const [item] = await tx`
          INSERT INTO meal_items (
            meal_id, food_item_id, food_name_snapshot, quantity, unit, preparation_method,
            kcal, protein_g, carbs_g, fat_g, fibre_g, estimate_metadata
          ) VALUES (
            ${copy.id}, ${i.foodItemId}, ${i.foodNameSnapshot}, ${i.quantity}, ${i.unit},
            ${i.preparationMethod}, ${i.kcal}, ${i.proteinG}, ${i.carbsG},
            ${i.fatG}, ${i.fibreG}, ${i.estimateMetadata ? JSON.stringify(i.estimateMetadata) : null}::jsonb
          )
          RETURNING *
        `;
        copyItems.push(item);
      }

      await rebuildDailySummary(userId, targetDate, tx as unknown as DbClient);
      return { ...copy, items: copyItems };
    });

    res.status(201).json({ meal: duplicated });
  }),
);

mealsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';

    const deleted = await sql.begin(async (tx) => {
      const [row] = await tx<Array<{ id: string; localDate: string }>>`
        DELETE FROM meals WHERE id = ${id} AND user_id = ${userId} RETURNING id, local_date
      `;
      if (!row) throw new AppError(404, 'MEAL_NOT_FOUND', 'Meal not found.');
      const dateStr = toDateStr(row.localDate);
      await rebuildDailySummary(userId, dateStr, tx as unknown as DbClient);
      return { id: row.id, localDate: dateStr };
    });

    res.json({ deleted: true, id: deleted.id, localDate: deleted.localDate });
  }),
);
