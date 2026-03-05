import { Response, NextFunction } from 'express';
import prisma from '../config/prisma';
import { AuthRequest } from '../middleware/authMiddleware';
import { createError } from '../middleware/errorHandler';
import { generateUniqueSlug, paginate } from '../utils/helpers';
import { EventCategory, EventVisibility } from '@prisma/client';
import { Parser } from 'json2csv';

export const listEvents = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { page = 1, limit = 10, category, college, search } = req.query;
        const { take, skip } = paginate(Number(page), Number(limit));

        // Determine which visibilities this user can see
        let userCollegeId: number | null = null;
        if (req.user?.userId) {
            const me = await prisma.user.findUnique({ where: { id: req.user.userId }, select: { collegeId: true } });
            userCollegeId = me?.collegeId ?? null;
        }

        const where: any = { isActive: true };
        if (category) where.category = category as EventCategory;
        if (search) where.OR = [
            { title: { contains: search as string, mode: 'insensitive' } },
            { description: { contains: search as string, mode: 'insensitive' } },
        ];

        // College filter from query param (explicit filter from UI)
        if (college) where.collegeId = Number(college);

        // Visibility filtering — core college isolation logic
        if (req.user?.role === 'admin') {
            // Admin sees ALL events — no visibility filter applied
        } else if (!req.user) {
            // Not logged in → only public events
            where.visibility = 'public';
        } else if (userCollegeId) {
            // Logged in with a college → public + their own college_only + invited events for their college
            where.OR = [
                { visibility: 'public' },
                { visibility: 'college_only', collegeId: userCollegeId },
                { visibility: 'invited', invitedColleges: { some: { collegeId: userCollegeId } } },
            ];
        } else {
            // Logged in but no college assigned → only public events
            where.visibility = 'public';
        }

        const [events, total] = await Promise.all([
            prisma.event.findMany({
                where,
                take,
                skip,
                orderBy: { date: 'asc' },
                include: {
                    organizer: { select: { id: true, name: true, avatar: true } },
                    college: { select: { id: true, name: true, logoUrl: true } },
                    _count: { select: { registrations: { where: { status: 'going' } } } },
                },
            }),
            prisma.event.count({ where }),
        ]);

        res.json({ events, total, page: Number(page), limit: take, totalPages: Math.ceil(total / take) });
    } catch (err) {
        next(err);
    }
};

export const getEvent = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const event = await prisma.event.findUnique({
            where: { slug: req.params.slug },
            include: {
                organizer: { select: { id: true, name: true, avatar: true, email: true } },
                college: { select: { id: true, name: true, city: true } },
                invitedColleges: { include: { college: true } },
                _count: { select: { registrations: { where: { status: 'going' } } } },
            },
        });
        if (!event) return next(createError(404, 'Event not found'));
        res.json(event);
    } catch (err) {
        next(err);
    }
};

export const createEvent = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const user = req.user!;
        const { title, description, bannerUrl, category, date, endDate, venue, onlineLink, maxParticipants, deadline, visibility, isPaid, ticketPrice, invitedCollegeIds } = req.body;

        const slug = await generateUniqueSlug(title);
        const event = await prisma.event.create({
            data: {
                title, description, bannerUrl, category, slug,
                date: new Date(date),
                endDate: endDate ? new Date(endDate) : null,
                venue, onlineLink,
                maxParticipants: Number(maxParticipants),
                deadline: new Date(deadline),
                visibility: visibility || 'public',
                isPaid: !!isPaid,
                ticketPrice: isPaid ? Number(ticketPrice) : 0,
                organizerId: user.userId,
                invitedColleges: invitedCollegeIds?.length
                    ? { create: invitedCollegeIds.map((cId: number) => ({ collegeId: cId })) }
                    : undefined,
            },
            include: {
                organizer: { select: { id: true, name: true } },
                invitedColleges: { include: { college: true } },
            },
        });
        res.status(201).json(event);
    } catch (err) {
        next(err);
    }
};

export const updateEvent = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const event = await prisma.event.findUnique({ where: { id: Number(id) } });
        if (!event) return next(createError(404, 'Event not found'));
        if (event.organizerId !== req.user!.userId && req.user!.role !== 'admin') {
            return next(createError(403, 'Not authorized'));
        }
        const updated = await prisma.event.update({ where: { id: Number(id) }, data: req.body });
        res.json(updated);
    } catch (err) {
        next(err);
    }
};

export const deleteEvent = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const event = await prisma.event.findUnique({ where: { id: Number(id) } });
        if (!event) return next(createError(404, 'Event not found'));
        if (event.organizerId !== req.user!.userId && req.user!.role !== 'admin') {
            return next(createError(403, 'Not authorized'));
        }
        await prisma.event.update({ where: { id: Number(id) }, data: { isActive: false } });
        res.json({ message: 'Event deleted' });
    } catch (err) {
        next(err);
    }
};

export const getAttendees = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const event = await prisma.event.findUnique({ where: { id: Number(id) } });
        if (!event) return next(createError(404, 'Event not found'));
        if (event.organizerId !== req.user!.userId && req.user!.role !== 'admin') {
            return next(createError(403, 'Not authorized'));
        }
        const regs = await prisma.registration.findMany({
            where: { eventId: Number(id) },
            include: {
                user: { select: { id: true, name: true, email: true, avatar: true, college: true } },
                payment: true,
                ticket: true,
            },
        });
        res.json(regs);
    } catch (err) {
        next(err);
    }
};

export const exportCSV = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const event = await prisma.event.findUnique({ where: { id: Number(id) } });
        if (!event) return next(createError(404, 'Event not found'));
        if (event.organizerId !== req.user!.userId && req.user!.role !== 'admin') {
            return next(createError(403, 'Not authorized'));
        }
        const regs = await prisma.registration.findMany({
            where: { eventId: Number(id) },
            include: { user: { select: { name: true, email: true } }, ticket: { select: { isUsed: true } } },
        });
        const rows = regs.map(r => ({
            Name: r.user.name,
            Email: r.user.email,
            Status: r.status,
            Attended: r.ticket?.isUsed ? 'Yes' : 'No',
            RegisteredAt: r.createdAt.toISOString(),
        }));
        const parser = new Parser({ fields: ['Name', 'Email', 'Status', 'Attended', 'RegisteredAt'] });
        const csv = parser.parse(rows);
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${event.slug}-attendees.csv"`);
        res.send(csv);
    } catch (err) {
        next(err);
    }
};

export const generateAIDescription = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { title, category, venue } = req.body;

        // Try OpenAI if key is present
        if (process.env.OPENAI_API_KEY) {
            const OpenAI = (await import('openai')).default;
            const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
            const prompt = `Write a professional, engaging event description (3-4 sentences) for a college ${category} event titled "${title}" at "${venue}". Make it exciting and informative.`;
            const completion = await openai.chat.completions.create({
                model: 'gpt-3.5-turbo',
                messages: [{ role: 'user', content: prompt }],
                max_tokens: 200,
            });
            return res.json({ description: completion.choices[0].message.content });
        }

        // Local template fallback (no API key needed)
        const templates: Record<string, string[]> = {
            hackathon: [
                `Get ready to innovate at **${title}**, an intensive hackathon at ${venue} where students come together to build cutting-edge solutions in record time. Form your team, choose a challenge, and spend hours coding, designing, and pitching your way to victory. Whether you're a seasoned developer or a first-time hacker, this is your chance to learn fast, network with peers, and win exciting prizes. Don't miss out — register now and bring your best ideas!`,
                `${title} is a high-energy hackathon at ${venue} designed to push the boundaries of student innovation. Collaborate with brilliant minds from across colleges, tackle real-world problem statements, and showcase your technical skills to industry mentors. With prizes, swag, and invaluable experience on the line, this is the ultimate 24-hour coding challenge you won't want to miss.`,
            ],
            workshop: [
                `Join us for **${title}**, a hands-on workshop at ${venue} designed to equip you with practical skills and industry insights. Led by experienced practitioners, this session blends theory with real-world application so you leave with actionable knowledge. Whether you're a beginner or looking to level up, this workshop offers a structured, interactive learning experience unlike any classroom. Seats are limited — secure yours today!`,
                `${title} is an immersive workshop experience at ${venue} tailored for students eager to develop in-demand skills. Expect live demonstrations, guided exercises, and one-on-one Q&A with expert facilitators. Walk away with a project, a certificate, and a network of like-minded learners. Register early — this fills up fast!`,
            ],
            seminar: [
                `${title} is an enlightening seminar at ${venue} bringing together thought leaders, researchers, and students to explore the latest trends and breakthroughs in the field. Gain deep insights through expert talks, panel discussions, and interactive Q&A sessions that spark meaningful conversations. This is a must-attend event for anyone passionate about staying ahead of the curve. Register now to reserve your spot!`,
                `Attend **${title}** at ${venue} for an inspiring afternoon of knowledge-sharing and intellectual discourse. Our distinguished speakers will cover cutting-edge topics, share real-world experiences, and open the floor for in-depth discussion. Whether you're a student, researcher, or professional, this seminar offers a rare opportunity to learn directly from the best in the field.`,
            ],
            competition: [
                `Compete, conquer, and claim glory at **${title}** — the ultimate competition held at ${venue} that challenges participants to bring their A-game. Test your skills against the brightest students from top colleges, impress a panel of expert judges, and compete for exciting prizes and recognition. This is your moment to shine — register now and show what you're made of!`,
                `${title} at ${venue} is the competition you've been training for. Demonstrate your expertise, creativity, and problem-solving under pressure, and measure yourself against the best students in the region. With bragging rights, trophies, and cash prizes up for grabs, there's everything to play for. Sign up today and bring your best game!`,
            ],
            meetup: [
                `${title} is a casual yet inspiring meetup at ${venue} where students, enthusiasts, and professionals come together to connect, share ideas, and grow their networks. Expect lightning talks, open discussions, and plenty of opportunities to meet people who share your passion. Whether you're looking for collaborators, mentors, or just great conversations — this is the place to be. Join us!`,
                `Come as you are to **${title}** at ${venue} — a friendly meetup built around community, curiosity, and connection. Share your projects, hear what others are working on, and build relationships that go beyond the classroom. With a relaxed atmosphere and an engaged crowd, every conversation has the potential to lead somewhere amazing. See you there!`,
            ],
        };

        const pool = templates[category] || templates['seminar'];
        const description = pool[Math.floor(Math.random() * pool.length)].replace(/\*\*/g, '');

        res.json({ description });
    } catch (err) {
        next(err);
    }
};
