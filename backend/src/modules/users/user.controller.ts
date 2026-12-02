import { Request, Response, NextFunction } from 'express';
import { UserService } from './user.service';
import { sendSuccess, sendCreated, sendPaginated } from '../../common/response';
import { getPagination } from '../../common/pagination';

const userService = new UserService();

export class UserController {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { skip, take, page, pageSize } = getPagination(req);
      const { items, total } = await userService.list(req.user!.orgId, {
        skip,
        take,
        search: req.query.search as string,
      });
      sendPaginated(res, items, total, page, pageSize);
    } catch (e) {
      next(e);
    }
  }

  async listRoles(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const roles = await userService.listRoles(req.user!.orgId);
      sendSuccess(res, roles);
    } catch (e) {
      next(e);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await userService.getById(req.params.id, req.user!.orgId);
      sendSuccess(res, user);
    } catch (e) {
      next(e);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await userService.create(req.user!.orgId, req.body, req.user!.sub);
      sendCreated(res, user, 'User created successfully');
    } catch (e) {
      next(e);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await userService.update(req.params.id, req.user!.orgId, req.body, req.user!.sub);
      sendSuccess(res, user, 'User updated successfully');
    } catch (e) {
      next(e);
    }
  }

  async activate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await userService.setActive(req.params.id, req.user!.orgId, true, req.user!.sub);
      sendSuccess(res, null, 'User activated');
    } catch (e) {
      next(e);
    }
  }

  async deactivate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await userService.setActive(req.params.id, req.user!.orgId, false, req.user!.sub);
      sendSuccess(res, null, 'User deactivated');
    } catch (e) {
      next(e);
    }
  }

  async assignRoles(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await userService.assignRoles(req.params.id, req.user!.orgId, req.body, req.user!.sub);
      sendSuccess(res, null, 'Roles assigned successfully');
    } catch (e) {
      next(e);
    }
  }
}
