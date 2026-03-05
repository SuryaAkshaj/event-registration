import { Request, Response, NextFunction } from 'express';
import prisma from '../config/prisma';
import { AuthRequest } from '../middleware/authMiddleware';
import { createError } from '../middleware/errorHandler';

export const listColleges = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const colleges = await prisma.college.findMany({ orderBy: { name: 'asc' } });
        res.json(colleges);
    } catch (err) {
        next(err);
    }
};

export const createCollege = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { name, domain, logoUrl, city } = req.body;
        const college = await prisma.college.create({ data: { name, domain, logoUrl, city } });
        res.status(201).json(college);
    } catch (err) {
        next(err);
    }
};

export const updateCollege = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const college = await prisma.college.update({
            where: { id: Number(id) },
            data: req.body,
        });
        res.json(college);
    } catch (err) {
        next(err);
    }
};

export const getMe = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const user = await prisma.user.findUnique({
            where: { id: req.user!.userId },
            select: { id: true, name: true, email: true, role: true, avatar: true, collegeId: true, college: true, createdAt: true },
        });
        if (!user) return next(createError(404, 'User not found'));
        res.json(user);
    } catch (err) {
        next(err);
    }
};

export const updateMe = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { name, avatar, collegeId } = req.body;
        const user = await prisma.user.update({
            where: { id: req.user!.userId },
            data: { name, avatar, collegeId },
            select: { id: true, name: true, email: true, role: true, avatar: true, collegeId: true, createdAt: true },
        });
        res.json(user);
    } catch (err) {
        next(err);
    }
};

export const getAdminAnalytics = async (_req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const [totalUsers, totalEvents, totalRegistrations, totalColleges] = await Promise.all([
            prisma.user.count(),
            prisma.event.count({ where: { isActive: true } }),
            prisma.registration.count({ where: { status: 'going' } }),
            prisma.college.count(),
        ]);
        const recentEvents = await prisma.event.findMany({
            where: { isActive: true },
            take: 5,
            orderBy: { createdAt: 'desc' },
            include: { organizer: { select: { name: true } }, _count: { select: { registrations: true } } },
        });
        res.json({ totalUsers, totalEvents, totalRegistrations, totalColleges, recentEvents });
    } catch (err) {
        next(err);
    }
};

export const adminListEvents = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const events = await prisma.event.findMany({
            include: { organizer: { select: { name: true, email: true } }, college: true, _count: { select: { registrations: true } } },
            orderBy: { createdAt: 'desc' },
        });
        res.json(events);
    } catch (err) {
        next(err);
    }
};

export const adminDeleteEvent = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await prisma.event.update({ where: { id: Number(req.params.id) }, data: { isActive: false } });
        res.json({ message: 'Event removed by admin' });
    } catch (err) {
        next(err);
    }
};

export const adminListUsers = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const users = await prisma.user.findMany({
            select: { id: true, name: true, email: true, role: true, collegeId: true, college: true, createdAt: true },
            orderBy: { createdAt: 'desc' },
        });
        res.json(users);
    } catch (err) {
        next(err);
    }
};
