// src/feeds.js
// All enabled RSS news feeds

export const feeds = [

  // ──────────────────────────────────────────────
  // NEWS: UK National
  // ──────────────────────────────────────────────
  {
    id: 'telegraph_news',
    name: 'The Telegraph – News',
    url: 'https://www.telegraph.co.uk/news/rss.xml',
    type: 'rss',
    category: 'news_uk',
    enabled: true
  },
  {
    id: 'dailymail_news',
    name: 'Daily Mail – News',
    url: 'https://www.dailymail.co.uk/news/index.rss',
    type: 'rss',
    category: 'news_uk',
    enabled: true
  },
  {
    id: 'guardian_uk',
    name: 'The Guardian – UK News',
    url: 'https://www.theguardian.com/uk/rss',
    type: 'rss',
    category: 'news_uk',
    enabled: true
  },
  {
    id: 'times_news',
    name: 'The Times – News',
    url: 'https://www.thetimes.co.uk/rss/news',
    type: 'rss',
    category: 'news_uk',
    enabled: true
  },
  {
    id: 'reuters_news',
    name: 'Reuters – Top News',
    url: 'https://feeds.reuters.com/reuters/topNews',
    type: 'rss',
    category: 'news_uk',
    enabled: true
  },
  {
    id: 'independent_news',
    name: 'The Independent – News',
    url: 'https://www.independent.co.uk/news/rss',
    type: 'rss',
    category: 'news_uk',
    enabled: true
  },

  // ──────────────────────────────────────────────
  // NEWS: World
  // ──────────────────────────────────────────────
  {
    id: 'guardian_world',
    name: 'The Guardian – World News',
    url: 'https://www.theguardian.com/world/rss',
    type: 'rss',
    category: 'news_world',
    enabled: true
  },
  {
    id: 'bbc_world',
    name: 'BBC News – World',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    type: 'rss',
    category: 'news_world',
    enabled: true
  },
  {
    id: 'reuters_world',
    name: 'Reuters – World News',
    url: 'https://feeds.reuters.com/reuters/worldnews',
    type: 'rss',
    category: 'news_world',
    enabled: true
  },

  // ──────────────────────────────────────────────
  // NEWS: Local – Somerset & Devon
  // ──────────────────────────────────────────────
  {
    id: 'somerset_live',
    name: 'Somerset Live – News',
    url: 'https://www.somersetlive.co.uk/news/?service=rss',
    type: 'rss',
    category: 'news_local',
    enabled: true
  },
  {
    id: 'somerset_county_gazette',
    name: 'Somerset County Gazette – News',
    url: 'https://www.somersetcountygazette.co.uk/news/rss/',
    type: 'rss',
    category: 'news_local',
    enabled: true
  },
  {
    id: 'devon_live',
    name: 'Devon Live – News',
    url: 'https://www.devonlive.com/news/?service=rss',
    type: 'rss',
    category: 'news_local',
    enabled: true
  },
  {
    id: 'exeter_express',
    name: 'Exeter Express & Echo – News',
    url: 'https://www.exeterexpressandecho.co.uk/news/?service=rss',
    type: 'rss',
    category: 'news_local',
    enabled: true
  },
  {
    id: 'bbc_somerset',
    name: 'BBC News – Somerset',
    url: 'https://feeds.bbci.co.uk/news/england/somerset/rss.xml',
    type: 'rss',
    category: 'news_local',
    enabled: true
  },
  {
    id: 'bbc_devon',
    name: 'BBC News – Devon',
    url: 'https://feeds.bbci.co.uk/news/england/devon/rss.xml',
    type: 'rss',
    category: 'news_local',
    enabled: true
  },
];

export const CATEGORY_LABELS = {
  news_uk:    'UK News',
  news_world: 'World News',
  news_local: 'Somerset & Devon',
};
