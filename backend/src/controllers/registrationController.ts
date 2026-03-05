import { Response, NextFunction } from 'express';
import prisma from '../config/prisma';
import { AuthRequest } from '../middleware/authMiddleware';
import { createError } from '../middleware/errorHandler';
import { generateQRCode, buildTicketQRData } from '../services/qrService';
import { sendEmail, emailTemplates } from '../services/emailService';
import { format } from 'date-fns';

export const registerForEvent = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const userId = req.user!.userId;
        const eventId = Number(req.params.id);

        const event = await prisma.event.findUnique({
            where: { id: eventId },
            include: {
                _count: { select: { registrations: { where: { status: 'going' } } } },
                invitedColleges: true,
                college: true,
            },
        });
        if (!event) return next(createError(404, 'Event not found'));
        if (new Date() > event.deadline) return next(createError(400, 'Registration deadline has passed'));

        // Visibility check
        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user) return next(createError(404, 'User not found'));

        if (event.visibility === 'college_only' && event.collegeId !== user.collegeId) {
            return next(createError(403, 'This event is restricted to students of the organizer\'s college'));
        }
        if (event.visibility === 'invited' && event.invitedColleges.length > 0) {
            const allowed = event.invitedColleges.some(ic => ic.collegeId === user.collegeId);
            if (!allowed) return next(createError(403, 'Your college is not invited to this event'));
        }

        const existing = await prisma.registration.findUnique({
            where: { userId_eventId: { userId, eventId } },
        });
        if (existing) return next(createError(409, 'Already registered for this event'));

        // Capacity check
        const going = event._count.registrations;
        const status = going >= event.maxParticipants ? 'waitlist' : 'going';

        let registration = await prisma.registration.create({
            data: { userId, eventId, status },
        });

        // Create ticket + QR if going (skip for paid events — QR generated after payment)
        if (status === 'going' && !event.isPaid) {
            const qrData = buildTicketQRData(registration.id, userId, eventId);
            const qrCodeDataUrl = await generateQRCode(qrData);
            await prisma.ticket.create({
                data: { registrationId: registration.id, eventId, userId, qrData },
            });
            registration = await prisma.registration.update({
                where: { id: registration.id },
                data: { qrCode: qrCodeDataUrl },
            });

            // Send confirmation email for free events
            const dateStr = format(event.date, 'PPP p');
            sendEmail(
                user.email,
                `Registration Confirmed: ${event.title}`,
                emailTemplates.registrationConfirmation(user.name, event.title, dateStr, qrCodeDataUrl)
            );
        }

        res.status(201).json({ registration, status });
    } catch (err) {
        next(err);
    }
};

export const getMyRegistrations = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const userId = req.user!.userId;
        const regs = await prisma.registration.findMany({
            where: { userId },
            include: {
                event: {
                    include: {
                        organizer: { select: { name: true } },
                        college: { select: { name: true } },
                    },
                },
                ticket: true,
                payment: true,
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(regs);
    } catch (err) {
        next(err);
    }
};

export const cancelRegistration = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const userId = req.user!.userId;
        const { id } = req.params;
        const reg = await prisma.registration.findUnique({ where: { id: Number(id) } });
        if (!reg) return next(createError(404, 'Registration not found'));
        if (reg.userId !== userId) return next(createError(403, 'Not your registration'));
        if (reg.status === 'cancelled') return next(createError(400, 'Already cancelled'));

        await prisma.registration.update({ where: { id: Number(id) }, data: { status: 'cancelled' } });

        // Promote from waitlist if available
        const waitlisted = await prisma.registration.findFirst({
            where: { eventId: reg.eventId, status: 'waitlist' },
            orderBy: { createdAt: 'asc' },
        });
        if (waitlisted) {
            const qrData = buildTicketQRData(waitlisted.id, waitlisted.userId, waitlisted.eventId);
            const qrCodeDataUrl = await generateQRCode(qrData);
            await prisma.ticket.create({
                data: { registrationId: waitlisted.id, eventId: waitlisted.eventId, userId: waitlisted.userId, qrData },
            });
            await prisma.registration.update({
                where: { id: waitlisted.id },
                data: { status: 'going', qrCode: qrCodeDataUrl },
            });
        }

        res.json({ message: 'Registration cancelled' });
    } catch (err) {
        next(err);
    }
};

export const cleanupRegistration = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const eventId = Number(req.params.id);
        const userId = req.user!.userId;

        // Find existing registration
        const registration = await prisma.registration.findUnique({
            where: { userId_eventId: { userId, eventId } },
            include: { payment: true, ticket: true }
        });

        // Only cleanup if it exists, is unpaid, and has no ticket (meaning it was abandoned mid-checkout)
        if (registration && !registration.ticket && (!registration.payment || registration.payment.status !== 'completed')) {
            if (registration.payment) {
                await prisma.payment.delete({ where: { id: registration.payment.id } });
            }
            await prisma.registration.delete({ where: { id: registration.id } });
        }

        res.json({ message: 'Cleanup complete' });
    } catch (err) {
        // Just send success, this is a background cleanup
        res.json({ message: 'Cleanup complete' });
    }
};

