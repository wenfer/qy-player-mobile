import { parseNfo } from '../core/nfo/nfo-parser';

describe('NfoParser Core Service', () => {
  it('correctly parses a standard Movie NFO', () => {
    const xml = `<?xml version="1.0" encoding="utf-8" standalone="yes"?>
<movie>
  <title>奥本海默</title>
  <originaltitle>Oppenheimer</originaltitle>
  <sorttitle>Oppenheimer</sorttitle>
  <rating>8.8</rating>
  <year>2023</year>
  <releasedate>2023-07-21</releasedate>
  <plot><![CDATA[美籍犹太裔物理学家罗伯特·奥本海默领导曼哈顿计划研发原子弹的故事。]]></plot>
  <tagline>改变世界的人</tagline>
  <runtime>180</runtime>
  <mpaa>R</mpaa>
  <studio>Universal Pictures</studio>
  <genre>剧情</genre>
  <genre>传记</genre>
  <genre>历史</genre>
  <director>克里斯托弗·诺兰</director>
  <writer>克里斯托弗·诺兰</writer>
  <actor>
    <name>基里安·墨菲</name>
    <role>J. Robert Oppenheimer</role>
    <thumb>https://image.tmdb.org/t/p/w500/cillian.jpg</thumb>
  </actor>
  <actor>
    <name>小罗伯特·唐尼</name>
    <role>Lewis Strauss</role>
  </actor>
  <thumb aspect="poster">https://image.tmdb.org/t/p/w500/oppenheimer_poster.jpg</thumb>
  <fanart>
    <thumb>https://image.tmdb.org/t/p/original/oppenheimer_fanart.jpg</thumb>
  </fanart>
</movie>`;

    const meta = parseNfo(xml);
    expect(meta.type).toBe('movie');
    expect(meta.title).toBe('奥本海默');
    expect(meta.originalTitle).toBe('Oppenheimer');
    expect(meta.sortTitle).toBe('Oppenheimer');
    expect(meta.year).toBe(2023);
    expect(meta.releaseDate).toBe('2023-07-21');
    expect(meta.rating).toBe(8.8);
    expect(meta.plot).toBe('美籍犹太裔物理学家罗伯特·奥本海默领导曼哈顿计划研发原子弹的故事。');
    expect(meta.tagline).toBe('改变世界的人');
    expect(meta.runtimeMinutes).toBe(180);
    expect(meta.mpaa).toBe('R');
    expect(meta.studio).toBe('Universal Pictures');
    expect(meta.genres).toEqual(['剧情', '传记', '历史']);
    expect(meta.directors).toEqual(['克里斯托弗·诺兰']);
    expect(meta.writers).toEqual(['克里斯托弗·诺兰']);
    expect(meta.actors).toHaveLength(2);
    expect(meta.actors[0].name).toBe('基里安·墨菲');
    expect(meta.actors[0].role).toBe('J. Robert Oppenheimer');
    expect(meta.actors[0].thumb).toBe('https://image.tmdb.org/t/p/w500/cillian.jpg');
    expect(meta.actors[1].name).toBe('小罗伯特·唐尼');
    expect(meta.poster).toBe('https://image.tmdb.org/t/p/w500/oppenheimer_poster.jpg');
    expect(meta.fanart).toBe('https://image.tmdb.org/t/p/original/oppenheimer_fanart.jpg');
  });

  it('correctly parses TV Show and Episode NFOs', () => {
    const showXml = `
<tvshow>
  <title>绝命毒师</title>
  <originaltitle>Breaking Bad</originaltitle>
  <year>2008</year>
  <plot>化学老师华特·怀特的故事</plot>
  <genre>犯罪</genre>
  <genre>惊悚</genre>
</tvshow>`;

    const showMeta = parseNfo(showXml);
    expect(showMeta.type).toBe('tvshow');
    expect(showMeta.title).toBe('绝命毒师');
    expect(showMeta.originalTitle).toBe('Breaking Bad');
    expect(showMeta.genres).toEqual(['犯罪', '惊悚']);

    const epXml = `
<episodedetails>
  <title>试播集</title>
  <season>1</season>
  <episode>1</episode>
  <plot>华特得知自己患上晚期肺癌</plot>
  <runtime>58</runtime>
</episodedetails>`;

    const epMeta = parseNfo(epXml);
    expect(epMeta.type).toBe('episode');
    expect(epMeta.title).toBe('试播集');
    expect(epMeta.season).toBe(1);
    expect(epMeta.episode).toBe(1);
    expect(epMeta.runtimeMinutes).toBe(58);
  });

  it('handles XML entities and comments with high robustness', () => {
    const xmlWithEntities = `
<!-- This is a comment about the movie -->
<movie>
  <title>Tom &amp; Jerry &#39;Special&#39; &#x26; Friends</title>
  <plot>A &quot;wild&quot; adventure with Tom &amp; Jerry &lt;2024&gt;</plot>
</movie>`;

    const meta = parseNfo(xmlWithEntities);
    expect(meta.title).toBe("Tom & Jerry 'Special' & Friends");
    expect(meta.plot).toBe('A "wild" adventure with Tom & Jerry <2024>');
  });

  it('handles empty and malformed XML gracefully', () => {
    const emptyMeta = parseNfo('');
    expect(emptyMeta.type).toBe('unknown');
    expect(emptyMeta.title).toBe('');

    const brokenXml = '<movie><title>只有半截标题';
    const brokenMeta = parseNfo(brokenXml);
    expect(brokenMeta.type).toBe('movie');
    expect(brokenMeta.title).toBe('');
  });
});
