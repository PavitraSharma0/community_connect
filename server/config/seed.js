import { readFileSync } from 'node:fs';
import { randomBytes, scryptSync } from 'node:crypto';
import { Campaign, User, Session, AuthLimit, SiteContent } from '../models/index.js';
import { defaultSiteContent } from '../../shared/logic.js';

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

const seedVolunteers = [
  {
    email: 'ananya.sharma@community.org',
    profile: {
      name: 'Ananya Sharma',
      email: 'ananya.sharma@community.org',
      city: 'Delhi',
      bio: 'Urban gardener and weekend volunteer helping green neighbourhood parks.',
      interests: ['Environment', 'Health & wellbeing'],
      skills: ['Gardening', 'Teamwork', 'Communication'],
      availability: ['Weekends', 'Weekday mornings'],
    },
    views: { 'green-weekend': 6, 'lake-restoration': 4, 'wellness-walk': 3 },
    applications: [
      { id: 'green-weekend', attended: true, completed: [0, 1, 2], appliedAt: '2026-12-01T09:00:00.000Z', attendedAt: '2026-12-05T08:05:00.000Z' },
      { id: 'wellness-walk', attended: false, completed: [0], appliedAt: '2026-12-03T11:30:00.000Z' },
    ],
    logs: [
      { id: 'seed-log-ananya-1', campaignId: 'green-weekend', hours: 4, note: 'Planted 18 native saplings near Lodhi Garden Gate 2.', date: '2026-12-05T12:15:00.000Z' },
    ],
  },
  {
    email: 'rohan.kulkarni@community.org',
    profile: {
      name: 'Rohan Kulkarni',
      email: 'rohan.kulkarni@community.org',
      city: 'Mumbai',
      bio: 'Software mentor passionate about digital literacy and youth reading circles.',
      interests: ['Education', 'Community development'],
      skills: ['Teaching', 'Technology', 'Communication'],
      availability: ['Weekends', 'Weekday evenings'],
    },
    views: { 'learning-circle': 5, 'digital-bridges': 7, 'civic-tech-map': 4 },
    applications: [
      { id: 'learning-circle', attended: true, completed: [0, 1, 2], appliedAt: '2026-12-01T14:00:00.000Z', attendedAt: '2026-12-06T10:00:00.000Z' },
      { id: 'digital-bridges', attended: true, completed: [0, 1], appliedAt: '2026-12-04T16:20:00.000Z', attendedAt: '2026-12-08T15:00:00.000Z' },
    ],
    logs: [
      { id: 'seed-log-rohan-1', campaignId: 'learning-circle', hours: 3, note: 'Led a storytelling circle for 12 young readers.', date: '2026-12-06T13:10:00.000Z' },
      { id: 'seed-log-rohan-2', campaignId: 'digital-bridges', hours: 2, note: 'Helped 8 seniors set up email and 2FA safely.', date: '2026-12-08T17:05:00.000Z' },
    ],
  },
  {
    email: 'meera.nair@community.org',
    profile: {
      name: 'Meera Nair',
      email: 'meera.nair@community.org',
      city: 'Bengaluru',
      bio: 'Home baker and community organizer supporting zero-waste kitchens and wetland care.',
      interests: ['Hunger relief', 'Environment'],
      skills: ['Cooking', 'Teamwork', 'Gardening'],
      availability: ['Weekends', 'Flexible'],
    },
    views: { 'community-kitchen': 8, 'zero-waste-pantry': 5, 'lake-restoration': 4 },
    applications: [
      { id: 'community-kitchen', attended: true, completed: [0, 1, 2], appliedAt: '2026-12-02T08:15:00.000Z', attendedAt: '2026-12-07T09:00:00.000Z' },
      { id: 'lake-restoration', attended: false, completed: [0], appliedAt: '2026-12-05T10:00:00.000Z' },
    ],
    logs: [
      { id: 'seed-log-meera-1', campaignId: 'community-kitchen', hours: 3.5, note: 'Prepared and packed 90 hot lunch boxes with the morning team.', date: '2026-12-07T13:00:00.000Z' },
    ],
  },
  {
    email: 'kabir.mehta@community.org',
    profile: {
      name: 'Kabir Mehta',
      email: 'kabir.mehta@community.org',
      city: 'Pune',
      bio: 'Product designer contributing accessible graphics and civic mapping.',
      interests: ['Community development', 'Education'],
      skills: ['Design', 'Technology', 'Teamwork'],
      availability: ['Weekday evenings', 'Flexible'],
    },
    views: { 'design-for-good': 6, 'civic-tech-map': 5, 'digital-bridges': 2 },
    applications: [
      { id: 'design-for-good', attended: true, completed: [0, 1], appliedAt: '2026-12-02T18:00:00.000Z', attendedAt: '2026-12-07T14:00:00.000Z' },
    ],
    logs: [
      { id: 'seed-log-kabir-1', campaignId: 'design-for-good', hours: 2.5, note: 'Designed bilingual poster templates for local literacy drives.', date: '2026-12-07T16:45:00.000Z' },
    ],
  },
  {
    email: 'priya.iyer@community.org',
    profile: {
      name: 'Priya Iyer',
      email: 'priya.iyer@community.org',
      city: 'Pune',
      bio: 'Public health coordinator supporting senior wellness camps and nutrition drives.',
      interests: ['Health & wellbeing', 'Hunger relief'],
      skills: ['Communication', 'Teamwork', 'Cooking'],
      availability: ['Weekday mornings', 'Weekends'],
    },
    views: { 'senior-health-camp': 6, 'wellness-walk': 4, 'zero-waste-pantry': 3 },
    applications: [
      { id: 'senior-health-camp', attended: false, completed: [0], appliedAt: '2026-12-04T09:30:00.000Z' },
    ],
    logs: [
      { id: 'seed-log-priya-1', campaignId: 'senior-health-camp', hours: 1.5, note: 'Coordinated volunteer orientation and check-in sheets.', date: '2026-12-08T11:00:00.000Z' },
    ],
  },
];

export async function seed() {
  const campaigns = JSON.parse(readFileSync(new URL('../../shared/data/campaigns.json', import.meta.url)));
  await Promise.all([User.init(), Session.init(), Campaign.init(), AuthLimit.init(), SiteContent.init()]);
  for (const c of campaigns) {
    try {
      await Campaign.updateOne({ _id: c.id }, { $setOnInsert: { data: c, remaining: c.spots, registrations: 0 } }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  const passwordHash = hashPassword('volunteer1234');
  for (const v of seedVolunteers) {
    try {
      await User.updateOne(
        { email: v.email },
        { $setOnInsert: { email: v.email, passwordHash, role: 'volunteer', profile: v.profile, views: v.views, applications: v.applications, logs: v.logs } },
        { upsert: true }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  try {
    await User.updateOne(
      { email: 'admin@community.org' },
      {
        $setOnInsert: {
          email: 'admin@community.org',
          passwordHash: hashPassword('admin123456'),
          role: 'admin',
          profile: {
            name: 'Pavitra Sharma',
            email: 'admin@community.org',
            city: 'Delhi',
            bio: 'Platform administrator for Community Connect.',
            interests: ['Community development', 'Environment'],
            skills: ['Teamwork', 'Communication'],
            availability: ['Flexible'],
          },
          views: {},
          applications: [],
          logs: [],
        },
      },
      { upsert: true }
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  try {
    await SiteContent.updateOne({ _id: 'main' }, { $setOnInsert: { data: defaultSiteContent } }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}
