/**
 * Mock Instagram Graph API dataset for local development and pre-authorisation testing.
 * Mirrors the official Instagram API with Instagram Login `/me/media` structure.
 */

export const MOCK_INSTAGRAM_MEDIA = [
    {
        id: 'mock_ig_01',
        caption: 'Preventive health screening camp in Bhopal — early detection saves lives. #AmitiHealthcare #SwasthyaBharat',
        media_type: 'IMAGE',
        media_url: 'asset/health_checkup.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-12-10T10:30:00+05:30'
    },
    {
        id: 'mock_ig_02',
        caption: 'Highlights from our school health & hygiene workshop with students in Lal Ghati.',
        media_type: 'VIDEO',
        media_url: 'asset/students_ckeckup.webp',
        thumbnail_url: 'asset/students_ckeckup.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-12-08T14:15:00+05:30'
    },
    {
        id: 'mock_ig_03',
        caption: 'Snapshots from our community outreach and collaboration drive across Bhopal & Sehore.',
        media_type: 'CAROUSEL_ALBUM',
        media_url: 'asset/colab.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-12-05T11:00:00+05:30',
        children: {
            data: [
                { id: 'mock_ig_03_c1', media_type: 'IMAGE', media_url: 'asset/colab.webp' },
                { id: 'mock_ig_03_c2', media_type: 'IMAGE', media_url: 'asset/team.webp' },
                { id: 'mock_ig_03_c3', media_type: 'IMAGE', media_url: 'asset/meetup.jpg' }
            ]
        }
    },
    {
        id: 'mock_ig_04',
        caption: 'Sarva Mangal Bhojan Vitran Samiti — serving fresh, nutritious meals to patients and caregivers.',
        media_type: 'IMAGE',
        media_url: 'asset/food.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-12-02T09:45:00+05:30'
    },
    {
        id: 'mock_ig_05',
        caption: 'Samman Campaign winter relief distribution for families in Sehore.',
        media_type: 'IMAGE',
        media_url: 'asset/dist.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-11-28T16:20:00+05:30'
    },
    {
        id: 'mock_ig_06',
        caption: 'COVID-19 community awareness & vaccination facilitation drive.',
        media_type: 'IMAGE',
        media_url: 'asset/Awareness regarding Covid-19.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-11-24T12:10:00+05:30'
    },
    {
        id: 'mock_ig_07',
        caption: 'School health camp: vision and general checkups for young learners.',
        media_type: 'IMAGE',
        media_url: 'asset/school_camp.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-11-20T10:00:00+05:30'
    },
    {
        id: 'mock_ig_08',
        caption: 'Women-led community mobilization and livelihood dialogue.',
        media_type: 'CAROUSEL_ALBUM',
        media_url: 'asset/team.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-11-16T15:30:00+05:30',
        children: {
            data: [
                { id: 'mock_ig_08_c1', media_type: 'IMAGE', media_url: 'asset/team.webp' },
                { id: 'mock_ig_08_c2', media_type: 'IMAGE', media_url: 'asset/meetup.jpg' }
            ]
        }
    },
    {
        id: 'mock_ig_09',
        caption: '',
        media_type: 'IMAGE',
        media_url: 'asset/meetup.jpg',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-11-12T17:00:00+05:30'
    },
    {
        id: 'mock_ig_10',
        caption: 'Mental Health Internship field session with psychology students.',
        media_type: 'VIDEO',
        media_url: 'asset/amiti_hero.png',
        thumbnail_url: 'asset/amiti_hero.png',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-11-08T11:45:00+05:30'
    },
    {
        id: 'mock_ig_11',
        caption: 'Community health ambassadors conducting door-to-door awareness.',
        media_type: 'IMAGE',
        media_url: 'asset/health_checkup.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-11-04T09:30:00+05:30'
    },
    {
        id: 'mock_ig_12',
        caption: 'Partnering with local institutions for preventive healthcare access.',
        media_type: 'IMAGE',
        media_url: 'asset/colab.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-10-30T13:15:00+05:30'
    },
    {
        id: 'mock_ig_13',
        caption: 'Nutrition support for families visiting Bhopal Cancer Hospital.',
        media_type: 'IMAGE',
        media_url: 'asset/food.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-10-25T10:20:00+05:30'
    },
    {
        id: 'mock_ig_14',
        caption: 'Student wellness checkup and health education session.',
        media_type: 'IMAGE',
        media_url: 'asset/students_ckeckup.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-10-20T14:50:00+05:30'
    },
    {
        id: 'mock_ig_15',
        caption: 'Volunteer team briefing ahead of weekend rural health camp.',
        media_type: 'IMAGE',
        media_url: 'asset/team.webp',
        permalink: 'https://www.instagram.com/amiti_aws/',
        timestamp: '2026-10-15T08:40:00+05:30'
    }
];

export function getMockInstagramPage({ after = null, limit = 12 } = {}) {
    const startIndex = after ? Number.parseInt(after, 10) : 0;
    const safeStart = Number.isNaN(startIndex) || startIndex < 0 ? 0 : startIndex;
    const slice = MOCK_INSTAGRAM_MEDIA.slice(safeStart, safeStart + limit);
    const nextIndex = safeStart + slice.length;
    const hasMore = nextIndex < MOCK_INSTAGRAM_MEDIA.length;

    return {
        data: slice,
        paging: {
            cursors: {
                after: hasMore ? String(nextIndex) : null
            }
        }
    };
}
