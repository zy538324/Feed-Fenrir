// All enabled RSS news feeds

export const feeds = [

  // ── UK National ────────────────────────────────────────────────────────────
  {
    id: 'telegraph_news',
    name: 'The Telegraph – News',
    url: 'https://www.telegraph.co.uk/news/rss.xml',
    category: 'news_uk',
    enabled: true,
  },
  {
    id: 'dailymail_news',
    name: 'Daily Mail – News',
    url: 'https://www.dailymail.co.uk/news/index.rss',
    category: 'news_uk',
    enabled: true,
  },
  {
    id: 'guardian_uk',
    name: 'The Guardian – UK News',
    url: 'https://www.theguardian.com/uk/rss',
    category: 'news_uk',
    enabled: true,
  },
  {
    id: 'times_news',
    name: 'The Times – News',
    url: 'https://www.thetimes.co.uk/rss/news',
    category: 'news_uk',
    enabled: true,
  },
  {
    id: 'independent_news',
    name: 'The Independent – News',
    url: 'https://www.independent.co.uk/news/rss',
    category: 'news_uk',
    enabled: true,
  },
  {
    id: 'sky_uk',
    name: 'Sky News – UK',
    url: 'https://feeds.skynews.com/feeds/rss/uk.xml',
    category: 'news_uk',
    enabled: true,
  },

  // ── World ───────────────────────────────────────────────────────────────────
  {
    id: 'guardian_world',
    name: 'The Guardian – World News',
    url: 'https://www.theguardian.com/world/rss',
    category: 'news_world',
    enabled: true,
  },
  {
    id: 'bbc_world',
    name: 'BBC News – World',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    category: 'news_world',
    enabled: true,
  },
  {
    id: 'sky_world',
    name: 'Sky News – World',
    url: 'https://feeds.skynews.com/feeds/rss/world.xml',
    category: 'news_world',
    enabled: true,
  },
  {
    id: 'aljazeera_world',
    name: 'Al Jazeera – World',
    url: 'https://www.aljazeera.com/xml/rss/all.xml',
    category: 'news_world',
    enabled: true,
  },
  // Reuters retired their public RSS in 2020; use RSSHub bridge instead
  {
    id: 'reuters_world',
    name: 'Reuters – World News',
    url: 'https://rsshub.app/reuters/world',
    category: 'news_world',
    enabled: true,
  },

  // ── Local: Somerset & Devon ─────────────────────────────────────────────────
  {
    id: 'somerset_live',
    name: 'Somerset Live – News',
    url: 'https://www.somersetlive.co.uk/news/?service=rss',
    category: 'news_local',
    enabled: true,
  },
  {
    id: 'somerset_county_gazette',
    name: 'Somerset County Gazette – News',
    url: 'https://www.somersetcountygazette.co.uk/news/rss/',
    category: 'news_local',
    enabled: true,
  },
  {
    id: 'devon_live',
    name: 'Devon Live – News',
    url: 'https://www.devonlive.com/news/?service=rss',
    category: 'news_local',
    enabled: true,
  },
  {
    id: 'exeter_express',
    name: 'Exeter Express & Echo – News',
    url: 'https://www.exeterexpressandecho.co.uk/news/?service=rss',
    category: 'news_local',
    enabled: true,
  },
  {
    id: 'bbc_somerset',
    name: 'BBC News – Somerset',
    url: 'https://feeds.bbci.co.uk/news/england/somerset/rss.xml',
    category: 'news_local',
    enabled: true,
  },
  {
    id: 'bbc_devon',
    name: 'BBC News – Devon',
    url: 'https://feeds.bbci.co.uk/news/england/devon/rss.xml',
    category: 'news_local',
    enabled: true,
  },
];

export const CATEGORY_LABELS = {
  news_uk:    'UK News',
  news_world: 'World News',
  news_local: 'Somerset & Devon',
};
