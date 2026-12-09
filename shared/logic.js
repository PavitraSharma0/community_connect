export const causes = ['Environment', 'Education', 'Hunger relief', 'Health & wellbeing', 'Community development'];
export const skills = ['Gardening', 'Teaching', 'Cooking', 'Technology', 'Design', 'Communication', 'Teamwork'];
export const availability = ['Weekday mornings', 'Weekday evenings', 'Weekends', 'Flexible'];
export function filterCampaigns(campaigns, filters) {
  const query = (filters.query || '').trim().toLowerCase();
  return campaigns.filter(c => (!query || `${c.title} ${c.description} ${c.cause} ${c.location} ${c.skills.join(' ')}`.toLowerCase().includes(query)) && (!filters.cause || c.cause === filters.cause) && (!filters.location || c.location === filters.location) && (!filters.mode || c.mode === filters.mode) && (!filters.date || c.date >= filters.date));
}
export function recommendation(campaign, profile, views = {}) {
  const reasons = [];
  let score = 0;
  if (profile?.interests?.includes(campaign.cause)) { score += 50; reasons.push(`Matches your interest in ${campaign.cause.toLowerCase()}`); }
  const matchedSkills = campaign.skills.filter(s => profile?.skills?.includes(s));
  if (matchedSkills.length) { score += Math.min(30, matchedSkills.length * 15); reasons.push(`Uses your ${matchedSkills.join(' and ').toLowerCase()} skills`); }
  if (views[campaign.id]) { score += Math.min(20, views[campaign.id] * 5); reasons.push('You have explored this campaign'); }
  return { score, reasons: reasons.length ? reasons : ['Explore a new way to make a difference'] };
}
export function validHours(value, max) { return Number.isFinite(Number(value)) && Number(value) > 0 && Number(value) <= max; }
export function dateLabel(value) { return new Date(value + 'T12:00:00').toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' }); }
export const defaultSiteContent = {
  heroEyebrow: 'GOOD PEOPLE. GREAT POSSIBILITIES.',
  heroTitle: 'Small actions.',
  heroHighlight: 'Lasting change.',
  heroSubtitle: 'Find a cause close to your heart. Meet people who care. Together, let’s build a kinder, stronger community.',
  heroNoteTitle: 'Growing good, together.',
  heroNoteSubtitle: 'One community. Countless possibilities.',
  storyEyebrow: 'OUR STORY',
  storyTitle: 'We believe everyone has something to give.',
  storyBody: 'Community Connect is a demo nonprofit initiative bringing volunteers and neighbourhood causes together. From a child’s first storybook to a city’s next green space, we make room for everyday people to create extraordinary change.',
  bannerEyebrow: 'YOUR COMMUNITY IS CALLING',
  bannerTitle: 'Be part of something good.',
  bannerSubtitle: 'You don’t have to change the world in a day. Just start here.',
  footerTagline: 'A little of your time. A world of difference.',
  footerNote: 'Made for a better tomorrow',
};
