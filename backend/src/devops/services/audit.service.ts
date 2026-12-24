import logger from '../../utils/logger';
import { DevOpsAuditLog } from '../models/DevOpsAuditLog';

export async function audit(action: string, actorId: string, entityType: string, entityId: string, metadata: any = {}): Promise<void> {
  try {
    await DevOpsAuditLog.create({ action, actorId, entityType, entityId, metadata });
    logger.info(`[devops] ${action} ${entityType} ${entityId} by ${actorId}`);
  } catch {
    // auditing must never break the request
  }
}

export async function listAuditLog(params: any = {}): Promise<any[]> {
  const q: any = {};
  if (params.entityType) q.entityType = params.entityType;
  if (params.entityId) q.entityId = String(params.entityId);
  if (params.action) q.action = params.action;
  return DevOpsAuditLog.find(q).sort({ createdAt: -1 }).limit(Math.min(200, Number(params.limit) || 50)).lean();
}
