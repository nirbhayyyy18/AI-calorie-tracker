import { getSql } from '../db/index.js';
import { detectNewMilestones, type TriggeredMilestone } from '../domain/milestones.js';

export async function evaluateMilestonesForWeightLog(params: {
  userId: string;
  weightLogId: string;
  newWeightKg: number;
}): Promise<TriggeredMilestone[]> {
  const sql = getSql();

  return sql.begin(async (tx) => {
    const [activeGoal] = await tx<
      Array<{ id: string; startWeightKg: string; targetWeightKg: string }>
    >`
      SELECT id, start_weight_kg, target_weight_kg
      FROM goals
      WHERE user_id = ${params.userId} AND is_active = true
      ORDER BY effective_from DESC
      LIMIT 1
    `;

    if (!activeGoal) return [];

    const existingEvents = await tx<Array<{ milestoneWeightKg: string }>>`
      SELECT milestone_weight_kg
      FROM milestone_events
      WHERE user_id = ${params.userId} AND goal_id = ${activeGoal.id}
    `;

    const previousLogs = await tx<Array<{ weightKg: string }>>`
      SELECT weight_kg
      FROM weight_logs
      WHERE user_id = ${params.userId}
      ORDER BY measured_at DESC
      LIMIT 2
    `;

    const prevWeight = previousLogs[1] ? Number(previousLogs[1].weightKg) : null;

    const triggered = detectNewMilestones({
      startWeightKg: Number(activeGoal.startWeightKg),
      targetWeightKg: Number(activeGoal.targetWeightKg),
      previousWeightKg: prevWeight,
      newWeightKg: params.newWeightKg,
      existingMilestoneWeightsKg: existingEvents.map((e) => Number(e.milestoneWeightKg)),
    });

    for (const m of triggered) {
      await tx`
        INSERT INTO milestone_events (
          user_id, goal_id, milestone_weight_kg, direction, kg_from_start,
          source_weight_log_id, message
        ) VALUES (
          ${params.userId}, ${activeGoal.id}, ${m.milestoneWeightKg}, ${m.direction},
          ${m.kgFromStart}, ${params.weightLogId}, ${m.message}
        )
        ON CONFLICT (user_id, goal_id, milestone_weight_kg) DO NOTHING
      `;

      await tx`
        INSERT INTO notifications (user_id, type, title, message)
        VALUES (
          ${params.userId},
          'milestone',
          ${`🎉 ${m.kgFromStart} kg Milestone Reached!`},
          ${m.message}
        )
      `;
    }

    return triggered;
  });
}
