import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import type { DigestDto, DigestListEntry } from '../types';

const LEANING_LABEL: Record<string, string> = {
  left: 'left',
  right: 'right',
  center: 'center',
  other: 'other',
};

function Digest() {
  const [digest, setDigest] = useState<DigestDto | null>(null);
  const [dates, setDates] = useState<DigestListEntry[]>([]);
  const [selected, setSelected] = useState<string>('latest');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const load = useCallback(async (which: string) => {
    setLoading(true);
    setError(null);
    try {
      const d = which === 'latest' ? await api.latest() : await api.byDate(which);
      setDigest(d);
    } catch (e) {
      setDigest(null);
      setError(e instanceof Error ? e.message : 'Something went sideways.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    api.list(60).then(setDates).catch(() => {});
  }, []);

  useEffect(() => {
    load(selected);
  }, [selected, load]);

  const runNow = async () => {
    setRunning(true);
    setError(null);
    try {
      const result = await api.run();
      const list = await api.list(60);
      setDates(list);
      setSelected(result.date);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Pipeline run failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="app">
      <header className="hero">
        <div className="hero__stamp">not fake news*</div>
        <h1 className="hero__title">
          THE <span>DIGEST</span>
        </h1>
        <p className="hero__tag">// every angle, no spin — India politics, daily</p>
        <Link className="hero__back" to="/">
          ← home
        </Link>
      </header>

      <div className="controls">
        <select
          className="select"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="latest">★ latest</option>
          {dates.map((d) => (
            <option key={d.date} value={d.date}>
              {d.date} ({d.topics} topics{d.status !== 'ok' ? `, ${d.status}` : ''})
            </option>
          ))}
        </select>
        <button className="btn" onClick={() => load(selected)} disabled={loading}>
          ↻ refresh
        </button>
        <button className="btn btn--zap" onClick={runNow} disabled={running}>
          {running ? 'crunching…' : '⚡ run digest now'}
        </button>
      </div>

      {loading && (
        <div className="state">
          <div className="state__big">📰</div>
          <span className="spinner" />
          fetching hot takes from every direction...
        </div>
      )}

      {!loading && error && (
        <div className="state">
          <div className="state__big">🫠</div>
          {error}
          <div style={{ marginTop: 16 }}>
            <button className="btn btn--primary" onClick={runNow} disabled={running}>
              {running ? 'crunching…' : '⚡ run digest now'}
            </button>
          </div>
        </div>
      )}

      {!loading && !error && digest && digest.topics.length === 0 && (
        <div className="state">
          <div className="state__big">🦗</div>
          Digest ran but found nothing. Quiet news day, apparently.
        </div>
      )}

      {!loading &&
        !error &&
        digest?.topics.map((topic) => (
          <article className="topic" key={topic.rank}>
            <div className="topic__head">
              <div className="topic__rank">{topic.rank}</div>
              <h2 className="topic__title">{topic.title}</h2>
            </div>
            <p className="topic__oneline">{topic.oneLine}</p>

            <div className="topic__body">
              <div className="block">
                <div className="block__label">why it matters</div>
                <p className="block__why">{topic.whyItMatters}</p>
              </div>

              <div className="block">
                <div className="block__label">the neutral version</div>
                <p>{topic.neutralSummary}</p>
              </div>

              {topic.disputedFacts.length > 0 && (
                <div className="block">
                  <div className="block__label">disputed facts</div>
                  <ul className="disputed">
                    {topic.disputedFacts.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}

              {topic.publicSentiment && (
                <div className="block">
                  <div className="block__label">public sentiment</div>
                  <span className="sentiment">💬 {topic.publicSentiment}</span>
                </div>
              )}

              <div className="block">
                <div className="block__label">how each side spins it</div>
                <div className="framings">
                  {topic.framings.map((f, i) => (
                    <div className="framing" data-leaning={f.leaning} key={i}>
                      <span className="framing__tag">{LEANING_LABEL[f.leaning] ?? f.leaning}</span>
                      <p className="framing__reasoning">{f.reasoning}</p>
                      {f.emphasis.length > 0 && (
                        <ul className="framing__list">
                          {f.emphasis.map((e, j) => (
                            <li key={j}>{e}</li>
                          ))}
                        </ul>
                      )}
                      {f.omissions.length > 0 && (
                        <ul className="framing__list framing__list--omit">
                          {f.omissions.map((o, j) => (
                            <li key={j}>{o}</li>
                          ))}
                        </ul>
                      )}
                      {f.steelman && <p className="framing__steelman">"{f.steelman}"</p>}
                      <div className="framing__count">{f.sourceCount} source(s)</div>
                    </div>
                  ))}
                </div>
              </div>

              {topic.sources.length > 0 && (
                <div className="block">
                  <div className="block__label">receipts</div>
                  <div className="sources">
                    {topic.sources.map((s, i) => (
                      <a className="source" href={s.url} target="_blank" rel="noreferrer" key={i}>
                        <span className={`dot dot--${s.leaning}`} />
                        {s.name}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </article>
        ))}

      <footer className="credits">
        {digest ? `digest: ${digest.date} · generated ${new Date(digest.generatedAt).toLocaleString()}` : ''}
      </footer>
    </div>
  );
}

export default Digest;
