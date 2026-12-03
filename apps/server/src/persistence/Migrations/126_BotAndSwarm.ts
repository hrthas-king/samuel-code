import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Durable tables for persistent Bots, Swarm runs/tasks/evidence/approvals/handoffs,
// scoped memories/skills, Bot group chats, Graph workflows, Swarm routines,
// remote Swarm worker nodes, and evaluation datasets/runs/proposals.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    CREATE TABLE IF NOT EXISTS bots (
      bot_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      binding_version INTEGER NOT NULL,
      instructions_version INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS bot_memories (
      memory_id TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      owner_bot_id TEXT,
      project_id TEXT,
      title TEXT NOT NULL,
      version INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS bot_memories_scope_idx
    ON bot_memories (scope, owner_bot_id, project_id)
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS bot_skills (
      skill_id TEXT PRIMARY KEY,
      bot_id TEXT NOT NULL,
      name TEXT NOT NULL,
      version INTEGER NOT NULL,
      enabled INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS bot_skills_bot_idx ON bot_skills (bot_id)
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS bot_group_rooms (
      room_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS bot_group_messages (
      message_id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS bot_group_messages_room_idx
    ON bot_group_messages (room_id, created_at)
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS swarm_runs (
      swarm_run_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      parent_thread_id TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS swarm_runs_project_idx
    ON swarm_runs (project_id, created_at DESC)
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS swarm_runs_parent_thread_idx
    ON swarm_runs (parent_thread_id)
    WHERE parent_thread_id IS NOT NULL
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS swarm_tasks (
      task_id TEXT PRIMARY KEY,
      swarm_run_id TEXT NOT NULL,
      status TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      child_thread_id TEXT,
      delegated_task_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS swarm_tasks_run_idx
    ON swarm_tasks (swarm_run_id, created_at)
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS swarm_tasks_child_thread_idx
    ON swarm_tasks (child_thread_id)
    WHERE child_thread_id IS NOT NULL
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS swarm_approvals (
      approval_id TEXT PRIMARY KEY,
      swarm_run_id TEXT NOT NULL,
      task_id TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS swarm_approvals_run_idx
    ON swarm_approvals (swarm_run_id, status)
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS swarm_handoffs (
      handoff_id TEXT PRIMARY KEY,
      swarm_run_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS swarm_handoffs_run_idx
    ON swarm_handoffs (swarm_run_id, created_at)
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS swarm_command_receipts (
      receipt_key TEXT PRIMARY KEY,
      operation TEXT NOT NULL,
      result_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS graph_workflows (
      workflow_id TEXT PRIMARY KEY,
      project_id TEXT,
      name TEXT NOT NULL,
      version INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS graph_workflow_runs (
      run_id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS graph_workflow_runs_wf_idx
    ON graph_workflow_runs (workflow_id, started_at DESC)
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS swarm_routines (
      routine_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      enabled INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS swarm_routine_triggers (
      routine_id TEXT NOT NULL,
      trigger_key TEXT NOT NULL,
      swarm_run_id TEXT,
      status TEXT NOT NULL,
      triggered_at TEXT NOT NULL,
      PRIMARY KEY (routine_id, trigger_key)
    )
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS remote_swarm_nodes (
      node_id TEXT PRIMARY KEY,
      environment_id TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS remote_swarm_dispatches (
      dispatch_id TEXT PRIMARY KEY,
      node_id TEXT NOT NULL,
      swarm_run_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS remote_swarm_dispatches_run_idx
    ON remote_swarm_dispatches (swarm_run_id, updated_at DESC)
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS swarm_eval_datasets (
      dataset_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      version INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS swarm_eval_runs (
      eval_run_id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL,
      mode TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE IF NOT EXISTS swarm_candidate_proposals (
      proposal_id TEXT PRIMARY KEY,
      target_type TEXT NOT NULL,
      status TEXT NOT NULL,
      version INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    )
  `;
});
