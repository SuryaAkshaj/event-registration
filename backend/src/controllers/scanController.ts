import { Response, NextFunction } from 'express';
import prisma from '../config/prisma';
import { AuthRequest } from '../middleware/authMiddleware';
import { createError } from '../middleware/errorHandler';
import { verifyTicketQRData } from '../services/qrService';

export const scanTicket = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const eventId = Number(req.params.id);
        const { qrData } = req.body;
        const scannedById = req.user!.userId;

        if (!qrData) return next(createError(400, 'QR data is required'));

        // SECURITY: Verify HMAC signature — rejects any forged/tampered QR codes
        const parsed = verifyTicketQRData(qrData);
        if (!parsed) return next(createError(400, 'Invalid or tampered QR code'));

        if (parsed.eventId !== eventId) {
            return next(createError(400, 'This ticket is for a different event'));
        }

        // Verify the organizer owns this event (or is admin)
        const event = await prisma.event.findUnique({ where: { id: eventId } });
        if (!event) return next(createError(404, 'Event not found'));
        if (event.organizerId !== scannedById && req.user!.role !== 'admin') {
            return next(createError(403, 'Only the event organizer or admin can scan tickets'));
        }

        // Find ticket
        const ticket = await prisma.ticket.findUnique({
            where: { id: parsed.ticketId },
            include: {
                registration: {
                    include: { user: { select: { name: true, email: true } } }
                },
            },
        });

        if (!ticket) return next(createError(404, 'Ticket not found'));
        if (ticket.eventId !== eventId) return next(createError(400, 'Ticket does not belong to this event'));
        if (ticket.userId !== parsed.userId) return next(createError(400, 'Ticket user mismatch'));
        if (ticket.registration.status !== 'going') return next(createError(400, 'Registration is not active'));

        // Check if already scanned
        if (ticket.isUsed) {
            const attendance = await prisma.attendance.findUnique({ where: { ticketId: ticket.id } });
            return res.status(409).json({
                success: false,
                message: 'Ticket already used',
                alreadyUsed: true,
                scannedAt: attendance?.scannedAt,
                attendee: { name: ticket.registration.user.name, email: ticket.registration.user.email },
            });
        }

        // Mark as used and create attendance record atomically
        await prisma.$transaction([
            prisma.ticket.update({ where: { id: ticket.id }, data: { isUsed: true } }),
            prisma.attendance.create({ data: { ticketId: ticket.id, scannedById } }),
        ]);

        res.json({
            success: true,
            message: 'Entry granted!',
            attendee: { name: ticket.registration.user.name, email: ticket.registration.user.email },
        });
    } catch (err) {
        next(err);
    }
};
