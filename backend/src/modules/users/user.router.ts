import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { UserController } from './user.controller';

const router = Router();
const ctrl = new UserController();

router.use(authenticate);

router.get('/roles', authorize('users:read'), ctrl.listRoles.bind(ctrl));
router.get('/', authorize('users:read'), ctrl.list.bind(ctrl));
router.get('/:id', authorize('users:read'), ctrl.getById.bind(ctrl));
router.post('/', authorize('users:create'), ctrl.create.bind(ctrl));
router.patch('/:id', authorize('users:update'), ctrl.update.bind(ctrl));
router.patch('/:id/activate', authorize('users:update'), ctrl.activate.bind(ctrl));
router.patch('/:id/deactivate', authorize('users:update'), ctrl.deactivate.bind(ctrl));
router.patch('/:id/roles', authorize('users:update'), ctrl.assignRoles.bind(ctrl));

export default router;
