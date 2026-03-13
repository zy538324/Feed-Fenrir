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
    id: 'i_news',
    name: 'The i – News',
    url: 'https://inews.co.uk/feed',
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
  {
    id: 'ap_world',
    name: 'AP News – World',
    url: 'https://feeds.apnews.com/rss/apf-topnews',
    category: 'news_world',
    enabled: true,
  },
  {
    id: 'washpost_world',
    name: 'Washington Post – World',
    url: 'https://feeds.washingtonpost.com/rss/world',
    category: 'news_world',
    enabled: true,
  },

  // ── UK Politics ───────────────────────────────────────────────────────────
  {
    id: 'bbc_politics',
    name: 'BBC News – Politics',
    url: 'https://feeds.bbci.co.uk/news/politics/rss.xml',
    category: 'news_uk_politics',
    enabled: true,
  },
  {
    id: 'guardian_politics',
    name: 'The Guardian – Politics',
    url: 'https://www.theguardian.com/politics/rss',
    category: 'news_uk_politics',
    enabled: true,
  },
  {
    id: 'sky_politics',
    name: 'Sky News – Politics',
    url: 'https://feeds.skynews.com/feeds/rss/politics.xml',
    category: 'news_uk_politics',
    enabled: true,
  },
  {
    id: 'independent_politics',
    name: 'The Independent – Politics',
    url: 'https://www.independent.co.uk/news/uk/politics/rss',
    category: 'news_uk_politics',
    enabled: true,
  },
  {
    id: 'telegraph_politics',
    name: 'The Telegraph – Politics',
    url: 'https://www.telegraph.co.uk/politics/rss.xml',
    category: 'news_uk_politics',
    enabled: true,
  },
  {
    id: 'politics_home',
    name: 'PoliticsHome',
    url: 'https://www.politicshome.com/news/rss',
    category: 'news_uk_politics',
    enabled: true,
  },

  // ── World Politics ─────────────────────────────────────────────────────────
  {
    id: 'guardian_us_politics',
    name: 'The Guardian – US Politics',
    url: 'https://www.theguardian.com/us-news/us-politics/rss',
    category: 'news_world_politics',
    enabled: true,
  },
  {
    id: 'bbc_world_politics',
    name: 'BBC News – World',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    category: 'news_world_politics',
    enabled: true,
  },
  {
    id: 'politico_eu',
    name: 'Politico – Europe',
    url: 'https://www.politico.eu/feed/',
    category: 'news_world_politics',
    enabled: true,
  },
  {
    id: 'foreign_affairs',
    name: 'Foreign Affairs',
    url: 'https://www.foreignaffairs.com/rss.xml',
    category: 'news_world_politics',
    enabled: true,
  },
  {
    id: 'aljazeera_politics',
    name: 'Al Jazeera – Politics',
    url: 'https://www.aljazeera.com/xml/rss/all.xml',
    category: 'news_world_politics',
    enabled: true,
  },
  {
    id: 'fp_magazine',
    name: 'Foreign Policy',
    url: 'https://foreignpolicy.com/feed/',
    category: 'news_world_politics',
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
  news_uk:             'UK News',
  news_world:          'World News',
  news_uk_politics:    'UK Politics',
  news_world_politics: 'World Politics',
  news_local:          'Somerset & Devon',
};
