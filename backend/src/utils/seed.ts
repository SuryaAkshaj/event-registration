import 'dotenv/config';
import prisma from '../config/prisma';
import bcrypt from 'bcryptjs';

async function seed() {
    console.log('🌱 Seeding database...');

    // Colleges
    const colleges = await Promise.all([
        prisma.college.upsert({ where: { domain: 'mit.edu' }, update: {}, create: { name: 'MIT', domain: 'mit.edu', city: 'Cambridge' } }),
        prisma.college.upsert({ where: { domain: 'stanford.edu' }, update: {}, create: { name: 'Stanford University', domain: 'stanford.edu', city: 'Stanford' } }),
        prisma.college.upsert({ where: { domain: 'iit.ac.in' }, update: {}, create: { name: 'IIT Bombay', domain: 'iit.ac.in', city: 'Mumbai' } }),
        prisma.college.upsert({ where: { domain: 'bits.ac.in' }, update: {}, create: { name: 'BITS Pilani', domain: 'bits.ac.in', city: 'Pilani' } }),
        prisma.college.upsert({ where: { domain: 'woxsen.edu.in' }, update: {}, create: { name: 'Woxsen University', domain: 'woxsen.edu.in', city: 'Hyderabad' } }),
        prisma.college.upsert({ where: { domain: 'vit.ac.in' }, update: {}, create: { name: 'VIT University', domain: 'vit.ac.in', city: 'Vellore' } }),
        prisma.college.upsert({ where: { domain: 'srm.edu.in' }, update: {}, create: { name: 'SRM Institute of Science and Technology', domain: 'srm.edu.in', city: 'Chennai' } }),
        prisma.college.upsert({ where: { domain: 'manipal.edu' }, update: {}, create: { name: 'Manipal Institute of Technology', domain: 'manipal.edu', city: 'Manipal' } }),
    ]);
    console.log(`✅ Seeded ${colleges.length} colleges`);

    // Users
    const adminPassword = await bcrypt.hash('admin123', 12);
    const orgPassword = await bcrypt.hash('org123', 12);
    const userPassword = await bcrypt.hash('user123', 12);

    const admin = await prisma.user.upsert({
        where: { email: 'admin@eventhub.com' },
        update: {},
        create: { name: 'Admin User', email: 'admin@eventhub.com', password: adminPassword, role: 'admin' },
    });

    const organizer = await prisma.user.upsert({
        where: { email: 'organizer@iit.ac.in' },
        update: {},
        create: { name: 'Tech Club IIT', email: 'organizer@iit.ac.in', password: orgPassword, role: 'organizer', collegeId: colleges[2].id },
    });

    const participant = await prisma.user.upsert({
        where: { email: 'student@bits.ac.in' },
        update: {},
        create: { name: 'Alex Student', email: 'student@bits.ac.in', password: userPassword, role: 'participant', collegeId: colleges[3].id },
    });

    console.log('✅ Seeded 3 users (admin, organizer, participant)');

    // Events
    const event1 = await prisma.event.upsert({
        where: { slug: 'hackathon-2026' },
        update: {},
        create: {
            title: 'HackSphere 2026',
            slug: 'hackathon-2026',
            description: 'A 24-hour inter-college hackathon to build innovative solutions for real-world problems. Teams of up to 4 participants. Prizes worth ₹1,00,000!',
            category: 'hackathon',
            date: new Date('2026-04-15T09:00:00Z'),
            endDate: new Date('2026-04-16T09:00:00Z'),
            venue: 'IIT Bombay Main Auditorium, Mumbai',
            maxParticipants: 200,
            deadline: new Date('2026-04-10T23:59:59Z'),
            visibility: 'public',
            isPaid: false,
            organizerId: organizer.id,
            collegeId: colleges[2].id,
        },
    });

    const event2 = await prisma.event.upsert({
        where: { slug: 'ai-workshop-2026' },
        update: {},
        create: {
            title: 'Intro to AI/ML Workshop',
            slug: 'ai-workshop-2026',
            description: 'Hands-on workshop covering machine learning fundamentals, neural networks, and practical Python projects with scikit-learn and TensorFlow.',
            category: 'workshop',
            date: new Date('2026-03-20T10:00:00Z'),
            venue: 'CS Lab 3, IIT Bombay',
            maxParticipants: 50,
            deadline: new Date('2026-03-18T23:59:59Z'),
            visibility: 'college_only',
            isPaid: true,
            ticketPrice: 299,
            organizerId: organizer.id,
            collegeId: colleges[2].id,
        },
    });

    console.log('✅ Seeded 2 events');
    console.log('\n🎉 Seeding complete!');
    console.log('\n📌 Credentials:');
    console.log('  Admin:     admin@eventhub.com / admin123');
    console.log('  Organizer: organizer@iit.ac.in / org123');
    console.log('  Student:   student@bits.ac.in  / user123');
}

seed().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
