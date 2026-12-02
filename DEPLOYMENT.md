# EnterpriseX – Deployment Architecture Guide

## Production Architecture
- Nginx reverse proxy terminates SSL/TLS and routes requests.
- Backend API scales horizontally behind load balancer.
- PostgreSQL 16 with streaming replication and daily pg_dump backups.
- Redis cluster for BullMQ queue management and session cache.

## Backup & Recovery Procedure
```bash
# Backup database
pg_dump -U erp_user -d enterprisex -F c -b -v -f /backups/enterprisex_$(date +%Y%m%d_%H%M%S).dump

# Restore database
pg_restore -U erp_user -d enterprisex -v /backups/enterprisex_backup.dump
```
