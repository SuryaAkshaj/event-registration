import { Response, NextFunction } from 'express';
import Razorpay from 'razorpay';
import crypto from 'crypto';
import prisma from '../config/prisma';
import { AuthRequest } from '../middleware/authMiddleware';
import { createError } from '../middleware/errorHandler';
import { buildTicketQRData, generateQRCode } from '../services/qrService';
import { sendEmail, emailTemplates } from '../services/emailService';
import { format } from 'date-fns';

const getRazorpay = () => new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID || '',
    key_secret: process.env.RAZORPAY_KEY_SECRET || '',
});

export const createOrder = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { registrationId } = req.body;
        const reg = await prisma.registration.findUnique({
            where: { id: Number(registrationId) },
            include: { event: true },
        });
        if (!reg) return next(createError(404, 'Registration not found'));
        if (reg.userId !== req.user!.userId) return next(createError(403, 'Forbidden'));
        if (!reg.event.isPaid) return next(createError(400, 'Event is free'));

        const razorpay = getRazorpay();
        const receipt = `rcpt_${reg.id}_${Date.now()}`;
        const order = await razorpay.orders.create({
            amount: reg.event.ticketPrice * 100,
            currency: 'INR',
            receipt,
        });

        let payment = await prisma.payment.findUnique({ where: { registrationId: reg.id } });
        if (payment) {
            payment = await prisma.payment.update({
                where: { registrationId: reg.id },
                data: { razorpayOrderId: order.id, receipt, amount: reg.event.ticketPrice },
            });
        } else {
            payment = await prisma.payment.create({
                data: {
                    registrationId: reg.id,
                    amount: reg.event.ticketPrice,
                    currency: 'INR',
                    razorpayOrderId: order.id,
                    receipt,
                },
            });
        }

        res.json({ orderId: order.id, amount: order.amount, currency: order.currency, keyId: process.env.RAZORPAY_KEY_ID });
    } catch (err) {
        next(err);
    }
};

export const verifyPayment = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature, registrationId } = req.body;
        const secret = process.env.RAZORPAY_KEY_SECRET || '';
        const hmac = crypto.createHmac('sha256', secret);
        hmac.update(`${razorpay_order_id}|${razorpay_payment_id}`);
        const digest = hmac.digest('hex');

        if (digest !== razorpay_signature) {
            return next(createError(400, 'Payment verification failed'));
        }

        await prisma.payment.update({
            where: { registrationId: Number(registrationId) },
            data: { razorpayPaymentId: razorpay_payment_id, razorpaySignature: razorpay_signature, status: 'completed' },
        });

        // Generate QR ticket now that payment is confirmed
        const reg = await prisma.registration.findUnique({
            where: { id: Number(registrationId) },
            include: { event: true, user: { select: { name: true, email: true } }, ticket: true },
        });
        if (reg && reg.status === 'going' && !reg.ticket) {
            const qrData = buildTicketQRData(reg.id, reg.userId, reg.eventId);
            const qrCodeDataUrl = await generateQRCode(qrData);
            await prisma.ticket.create({ data: { registrationId: reg.id, eventId: reg.eventId, userId: reg.userId, qrData } });
            await prisma.registration.update({ where: { id: reg.id }, data: { qrCode: qrCodeDataUrl } });
            // Send confirmation email with QR
            if (reg.event && reg.user) {
                sendEmail(
                    reg.user.email,
                    `Payment Confirmed & Ticket: ${reg.event.title}`,
                    emailTemplates.registrationConfirmation(reg.user.name, reg.event.title, format(reg.event.date, 'PPP p'), qrCodeDataUrl)
                );
            }
        }

        res.json({ message: 'Payment verified successfully' });
    } catch (err) {
        next(err);
    }
};

export const refundPayment = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { paymentId } = req.params;
        const payment = await prisma.payment.findUnique({
            where: { id: Number(paymentId) },
            include: { registration: { include: { event: true } } },
        });
        if (!payment) return next(createError(404, 'Payment not found'));
        if (payment.registration.event.organizerId !== req.user!.userId && req.user!.role !== 'admin') {
            return next(createError(403, 'Only organizer can refund'));
        }
        if (!payment.razorpayPaymentId) return next(createError(400, 'No payment to refund'));

        const razorpay = getRazorpay();
        await razorpay.payments.refund(payment.razorpayPaymentId, { amount: payment.amount * 100 });
        await prisma.payment.update({ where: { id: payment.id }, data: { status: 'refunded' } });

        res.json({ message: 'Refund initiated' });
    } catch (err) {
        next(err);
    }
};
