// Every administrator change is recorded in audit_log (inside the same transaction as the change).
async function audit(db, adminId, action, entity, entityId, detail) {
  await db.execute(
    'INSERT INTO audit_log (admin_user_id, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?)',
    [adminId, action, entity, entityId == null ? null : String(entityId), detail ? String(detail).slice(0, 255) : null]);
}
module.exports = { audit };
