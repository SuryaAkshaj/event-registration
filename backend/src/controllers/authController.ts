import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../config/prisma';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/jwt';
import { createError } from '../middleware/errorHandler';

export const register = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { name, email, password, collegeId } = req.body;
        // SECURITY: Never accept role from client — always default to participant
        if (!name?.trim()) return next(createError(400, 'Name is required'));
        if (!email?.trim()) return next(createError(400, 'Email is required'));
        if (!password || password.length < 6) return next(createError(400, 'Password must be at least 6 characters'));

        const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
        if (existing) return next(createError(400, 'Email already in use'));

        const hashed = await bcrypt.hash(password, 12);
        const user = await prisma.user.create({
            data: {
                name: name.trim(),
                email: email.toLowerCase().trim(),
                password: hashed,
                role: 'participant', // Always participant — admins promote via DB/admin panel
                collegeId: collegeId ? Number(collegeId) : null,
            },
            select: { id: true, name: true, email: true, role: true, avatar: true, collegeId: true, createdAt: true },
        });

        const access = signAccessToken({ userId: user.id, role: user.role, email: user.email });
        const refresh = signRefreshToken({ userId: user.id, role: user.role, email: user.email });
        await prisma.user.update({ where: { id: user.id }, data: { refreshToken: refresh } });

        res.status(201).json({ user, access, refresh });
    } catch (err) {
        next(err);
    }
};

export const login = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { email, password } = req.body;
        const user = await prisma.user.findUnique({ where: { email } });
        if (!user || !user.password) return next(createError(401, 'Invalid credentials'));

        const valid = await bcrypt.compare(password, user.password);
        if (!valid) return next(createError(401, 'Invalid credentials'));

        const access = signAccessToken({ userId: user.id, role: user.role, email: user.email });
        const refresh = signRefreshToken({ userId: user.id, role: user.role, email: user.email });
        await prisma.user.update({ where: { id: user.id }, data: { refreshToken: refresh } });

        res.json({
            user: { id: user.id, name: user.name, email: user.email, role: user.role, avatar: user.avatar, collegeId: user.collegeId },
            access,
            refresh,
        });
    } catch (err) {
        next(err);
    }
};

export const refreshTokens = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { refresh } = req.body;
        if (!refresh) return next(createError(400, 'Refresh token required'));
        const payload = verifyRefreshToken(refresh);
        const user = await prisma.user.findUnique({ where: { id: payload.userId } });
        if (!user || user.refreshToken !== refresh) return next(createError(401, 'Invalid refresh token'));

        const newAccess = signAccessToken({ userId: user.id, role: user.role, email: user.email });
        const newRefresh = signRefreshToken({ userId: user.id, role: user.role, email: user.email });
        await prisma.user.update({ where: { id: user.id }, data: { refreshToken: newRefresh } });

        res.json({ access: newAccess, refresh: newRefresh });
    } catch (err) {
        next(err);
    }
};

export const logout = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { refresh } = req.body;
        if (refresh) {
            const payload = verifyRefreshToken(refresh);
            await prisma.user.update({ where: { id: payload.userId }, data: { refreshToken: null } }).catch(() => { });
        }
        res.json({ message: 'Logged out' });
    } catch {
        res.json({ message: 'Logged out' });
    }
};

export const googleCallback = async (req: Request, res: Response) => {
    const user = req.user as any;
    if (!user) return res.redirect(`${process.env.FRONTEND_URL}/login?error=auth_failed`);

    // Passport now serializes as { userId, role, email } (JwtPayload shape)
    const userId = user.userId ?? user.id;
    const userRole = user.role;
    const userEmail = user.email;

    const access = signAccessToken({ userId, role: userRole, email: userEmail });
    const refresh = signRefreshToken({ userId, role: userRole, email: userEmail });
    await prisma.user.update({ where: { id: userId }, data: { refreshToken: refresh } });

    res.redirect(`${process.env.FRONTEND_URL}/auth/callback?access=${access}&refresh=${refresh}`);
};

