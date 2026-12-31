import { Router } from 'express';
import { getSql, type DbClient } from '../db/index.js';
import { asyncHandler } from '../lib/errors.js';
import { getAuthenticatedUserId } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { assistantChatSchema } from '../schemas/api.js';
import {
  getDailyNutrition,
  getNutritionRange,
  getOrCreateProfile,
} from '../services/nutritionService.js';
import { rebuildDailySummary } from '../services/dailySummaryService.js';
import { evaluateMilestonesForWeightLog } from '../services/milestoneService.js';
import { sumMacros } from '../domain/calculations.js';
import { runGroundedAssistant, type AssistantProposedAction } from '../ai/gemini.js';
import { addDays, toLocalDateString } from '../lib/date.js';

export const assistantRouter = Router();

interface ExecutedActionSummary {
  type: 'log_water' | 'log_meal' | 'log_activity' | 'log_weight';
  label: string;
  detail: string;
}

async function executeProposedActions(params: {
  userId: string;
  localDate: string;
  waterGoalMl: number;
  actions: AssistantProposedAction[];
}): Promise<ExecutedActionSummary[]> {
  const sql = getSql();
  const executed: ExecutedActionSummary[] = [];

  for (const action of params.actions) {
    try {
      if (action.type === 'log_water') {
        const amountMl = Math.round(Number(action.amountMl));
        if (!Number.isFinite(amountMl) || amountMl < 25 || amountMl > 5000) continue;

        const newTotalMl = await sql.begin(async (tx) => {
          await tx`
            INSERT INTO water_logs (user_id, local_date, amount_ml)
            VALUES (${params.userId}, ${params.localDate}, ${amountMl})
          `;
          await rebuildDailySummary(params.userId, params.localDate, tx as unknown as DbClient);
          const [agg] = await tx<Array<{ total: string }>>`
            SELECT COALESCE(SUM(amount_ml), 0) AS total
            FROM water_logs
            WHERE user_id = ${params.userId} AND local_date = ${params.localDate}
          `;
          return Number(agg?.total ?? amountMl);
        });

        executed.push({
          type: 'log_water',
          label: `Added +${amountMl} ml water`,
          detail: `Today total: ${newTotalMl} / ${params.waterGoalMl} ml`,
        });
      } else if (action.type === 'log_meal') {
        const validItems = (action.items ?? []).filter(
          (i) => i && typeof i.name === 'string' && i.name.trim().length > 0 && Number(i.kcal) >= 0,
        );
        if (validItems.length === 0) continue;

        const totals = sumMacros(
          validItems.map((i) => ({
            kcal: Number(i.kcal) || 0,
            protein_g: Number(i.proteinG) || 0,
            carbs_g: Number(i.carbsG) || 0,
            fat_g: Number(i.fatG) || 0,
            fibre_g: Number(i.fibreG) || 0,
          })),
        );

        await sql.begin(async (tx) => {
          const [meal] = await tx<Array<{ id: string }>>`
            INSERT INTO meals (
              user_id, local_date, logged_at, meal_type, input_method, note, status,
              total_kcal, total_protein_g, total_carbs_g, total_fat_g, total_fibre_g
            ) VALUES (
              ${params.userId}, ${params.localDate}, now(), ${action.mealType || 'custom'},
              'text_ai', 'Logged via AI Assistant', 'confirmed',
              ${totals.kcal}, ${totals.protein_g}, ${totals.carbs_g}, ${totals.fat_g}, ${totals.fibre_g}
            )
            RETURNING id
          `;
          if (meal) {
            for (const i of validItems) {
              await tx`
                INSERT INTO meal_items (
                  meal_id, food_name_snapshot, quantity, unit,
                  kcal, protein_g, carbs_g, fat_g, fibre_g
                ) VALUES (
                  ${meal.id}, ${i.name.trim()}, ${Number(i.quantity) || 1}, ${i.unit || 'serving'},
                  ${Math.max(0, Number(i.kcal) || 0)},
                  ${Math.max(0, Number(i.proteinG) || 0)},
                  ${Math.max(0, Number(i.carbsG) || 0)},
                  ${Math.max(0, Number(i.fatG) || 0)},
                  ${Math.max(0, Number(i.fibreG) || 0)}
                )
              `;
            }
          }
          await rebuildDailySummary(params.userId, params.localDate, tx as unknown as DbClient);
        });

        executed.push({
          type: 'log_meal',
          label: `Logged ${action.mealType} (${totals.kcal} kcal)`,
          detail: `${validItems.map((i) => i.name).join(', ')} · Protein ${totals.protein_g}g`,
        });
      } else if (action.type === 'log_activity') {
        const duration = Math.max(1, Number(action.durationMinutes) || 10);
        const kcal = Math.max(0, Math.round(Number(action.estimatedKcal) || 0));

        await sql.begin(async (tx) => {
          await tx`
            INSERT INTO activities (
              user_id, local_date, started_at, activity_type, custom_label,
              duration_minutes, intensity, estimated_kcal, method, note
            ) VALUES (
              ${params.userId}, ${params.localDate}, now(), ${action.activityType || 'custom'},
              ${action.label || 'Activity'}, ${duration}, ${action.intensity || 'moderate'},
              ${kcal}, 'ai_assistant_net_met', ${action.note ?? 'Logged via AI Assistant'}
            )
          `;
          await rebuildDailySummary(params.userId, params.localDate, tx as unknown as DbClient);
        });

        executed.push({
          type: 'log_activity',
          label: `Logged ${action.label || action.activityType} (+${kcal} kcal)`,
          detail: `${duration} min · added to today's Total Burn`,
        });
      } else if (action.type === 'log_weight') {
        const weightKg = Number(action.weightKg);
        if (!Number.isFinite(weightKg) || weightKg < 25 || weightKg > 350) continue;

        const [created] = await sql<Array<{ id: string }>>`
          INSERT INTO weight_logs (user_id, local_date, measured_at, weight_kg, note, source)
          VALUES (${params.userId}, ${params.localDate}, now(), ${weightKg}, ${action.note ?? 'Logged via AI Assistant'}, 'manual')
          RETURNING id
        `;
        let milestoneText = '';
        if (created) {
          const ms = await evaluateMilestonesForWeightLog({
            userId: params.userId,
            weightLogId: created.id,
            newWeightKg: weightKg,
          });
          if (ms.length > 0) milestoneText = ` · 🎉 ${ms[0]!.message}`;
        }

        executed.push({
          type: 'log_weight',
          label: `Recorded weight: ${weightKg} kg`,
          detail: `${params.localDate}${milestoneText}`,
        });
      }
    } catch {
      // Never fake success if an action fails
    }
  }

  return executed;
}

assistantRouter.post(
  '/chat',
  aiRateLimiter,
  validateBody(assistantChatSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const input = req.body as {
      message: string;
      localDate?: string;
      history: Array<{ role: 'user' | 'assistant'; content: string }>;
    };

    const profile = await getOrCreateProfile(userId);
    const localDate = input.localDate ?? toLocalDateString(new Date(), profile.timezone);

    const [daily, weekly, recentWeights] = await Promise.all([
      getDailyNutrition(userId, localDate),
      getNutritionRange(userId, addDays(localDate, -6), localDate),
      sql<Array<{ localDate: string; weightKg: string }>>`
        SELECT local_date, weight_kg FROM weight_logs
        WHERE user_id = ${userId}
        ORDER BY measured_at DESC
        LIMIT 7
      `,
    ]);

    const contextSnapshot = {
      todayDate: localDate,
      timezone: profile.timezone,
      bodyWeightKg: daily.energy.latestWeightKg ?? 70,
      dietaryPreference: profile.dietaryPreference,
      languagePreference: profile.language,
      todayDataStatus: daily.dataStatus,
      todayConsumed: daily.totals,
      waterGoalMl: daily.targets.waterGoalMl,
      todayWaterMl: daily.waterMl,
      todayMeals: daily.meals.map((m) => ({
        mealType: m.mealType,
        totalKcal: Number(m.totalKcal),
        proteinG: Number(m.totalProteinG),
        items: m.items.map((i) => `${i.quantity} ${i.unit} ${i.foodNameSnapshot}`),
      })),
      todayActivities: daily.activities.map((a) => ({
        type: a.activityType,
        label: a.customLabel,
        durationMinutes: Number(a.durationMinutes),
        estimatedKcal: a.estimatedKcal,
      })),
      todayActivityKcal: daily.activityKcal,
      energyEstimates: {
        bmi: daily.energy.bmi?.bmi ?? null,
        bmrEstimate: daily.energy.bmr?.bmr ?? null,
        baselineTdeeEstimate: daily.energy.tdee?.baselineTdee ?? null,
        totalBurnToday: daily.energy.tdee
          ? daily.energy.tdee.baselineTdee + daily.activityKcal
          : null,
        dailyProfitToday: daily.energy.tdee
          ? daily.energy.tdee.baselineTdee + daily.activityKcal - daily.totals.kcal
          : null,
      },
      last7Days: {
        loggedDaysCount: weekly.loggedDaysCount,
        missingDaysCount: weekly.missingDaysCount,
        averages: weekly.averages,
      },
      recentWeights: recentWeights.map((w) => ({
        date: w.localDate,
        weightKg: Number(w.weightKg),
      })),
    };

    const { reply, actions, model, promptVersion, latencyMs } = await runGroundedAssistant({
      message: input.message,
      contextSnapshot,
      history: input.history,
    });

    const executedActions =
      actions.length > 0
        ? await executeProposedActions({
            userId,
            localDate,
            waterGoalMl: profile.waterGoalMl,
            actions,
          })
        : [];

    await sql`
      INSERT INTO ai_interactions (
        user_id, input_type, model, prompt_version, request_metadata,
        structured_result, status, latency_ms
      ) VALUES (
        ${userId}, 'assistant_chat', ${model}, ${promptVersion},
        ${JSON.stringify({ messageLength: input.message.length, localDate, actionsCount: executedActions.length })}::jsonb,
        ${JSON.stringify({ replyPreview: reply.slice(0, 300), executedActions })}::jsonb,
        'success', ${latencyMs}
      )
    `.catch(() => undefined);

    res.json({
      reply,
      executedActions,
      groundedOnDate: localDate,
      meta: { model, promptVersion, latencyMs },
    });
  }),
);
