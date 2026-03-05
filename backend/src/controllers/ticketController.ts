import { Response, NextFunction } from 'express';
import prisma from '../config/prisma';
import { AuthRequest } from '../middleware/authMiddleware';
import { createError } from '../middleware/errorHandler';

export const getTicket = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const reg = await prisma.registration.findUnique({
            where: { id: Number(req.params.registrationId) },
            include: {
                ticket: true,
                event: { select: { title: true, date: true, venue: true, slug: true } },
                user: { select: { name: true, email: true } },
            },
        });
        if (!reg) return next(createError(404, 'Registration not found'));
        if (reg.userId !== req.user!.userId && req.user!.role !== 'admin') {
            return next(createError(403, 'Forbidden'));
        }
        res.json(reg);
    } catch (err) {
        next(err);
    }
};

export const scanQR = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { qrData } = req.body;
        let parsed: { ticketId: number; userId: string; eventId: number };
        try {
            parsed = JSON.parse(qrData);
        } catch {
            return next(createError(400, 'Invalid QR data'));
        }

        const ticket = await prisma.ticket.findUnique({
            where: { id: parsed.ticketId },
            include: { registration: { include: { user: { select: { name: true, email: true } } } }, event: true },
        });
        if (!ticket) return next(createError(404, 'Ticket not found'));
        if (ticket.eventId !== parsed.eventId) return next(createError(400, 'QR mismatch'));

        // Only organizer of this event can scan
        if (ticket.event.organizerId !== req.user!.userId && req.user!.role !== 'admin') {
            return next(createError(403, 'Not the event organizer'));
        }
        if (ticket.isUsed) return res.json({ alreadyScanned: true, ticket });

        const [updatedTicket, attendance] = await prisma.$transaction([
            prisma.ticket.update({ where: { id: ticket.id }, data: { isUsed: true } }),
            prisma.attendance.create({ data: { ticketId: ticket.id, scannedById: req.user!.userId } }),
        ]);
        res.json({ success: true, attendee: ticket.registration.user, attendance });
    } catch (err) {
        next(err);
    }
};

export const getAttendance = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { eventId } = req.params;
        const event = await prisma.event.findUnique({ where: { id: Number(eventId) } });
        if (!event) return next(createError(404, 'Event not found'));
        if (event.organizerId !== req.user!.userId && req.user!.role !== 'admin') {
            return next(createError(403, 'Forbidden'));
        }
        const attendance = await prisma.attendance.findMany({
            where: { ticket: { eventId: Number(eventId) } },
            include: {
                ticket: { include: { registration: { include: { user: { select: { name: true, email: true } } } } } },
            },
            orderBy: { scannedAt: 'asc' },
        });
        res.json(attendance);
    } catch (err) {
        next(err);
    }
};
