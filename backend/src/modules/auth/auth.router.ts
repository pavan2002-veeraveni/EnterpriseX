import { Router } from 'express';
import { authController } from './auth.controller';
import { authenticate } from '../../middleware/authenticate';
import { authRateLimiter } from '../../middleware/rateLimiter';
import { validateBody } from '../../middleware/validate';
import { loginSchema, refreshTokenSchema, changePasswordSchema } from './auth.schema';

const router = Router();

// Public routes
router.post('/login', authRateLimiter, validateBody(loginSchema), authController.login.bind(authController));
router.post('/refresh', validateBody(refreshTokenSchema), authController.refresh.bind(authController));

// Protected routes
router.post('/logout', authenticate, authController.logout.bind(authController));
router.patch('/change-password', authenticate, validateBody(changePasswordSchema), authController.changePassword.bind(authController));
router.get('/profile', authenticate, authController.getProfile.bind(authController));

export default router;
