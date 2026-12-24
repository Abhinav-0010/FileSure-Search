// The page calls createSearch(rows) once, then calls the returned search function for each query.
// Follow a query through parse() for states, base() for ranked matches and search() for corrections.
'use strict';

// Count edits with optimal string alignment distance, including swaps of neighboring letters.
// Fragment mode ignores any unused text before and after the best match.
function distance(a, b, fragment = false) {
  // Each cell counts the cheapest edits between two prefixes. Only the last two rows are needed.
  // Starting at zero in fragment mode lets the match begin anywhere in the target word.
  let prev = Array.from({ length: b.length + 1 }, (_, j) => (fragment ? 0 : j)),
    older;
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      // Try deleting a letter, inserting one, or matching/replacing the current letter.
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1]));
      // A pair of swapped neighbors, as in "manhtan", also costs just one edit.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], older[j - 2] + 1);
      }
    }
    older = prev;
    prev = row;
  }

  // For fragments, stop at the best ending position. Otherwise consume the entire target.
  return fragment ? Math.min(...prev) : prev[b.length];
}

// Check whether two CINs differ by exactly one edit. Always compare the shorter string first.
function oneEdit(a, b) {
  if (a.length > b.length) {
    return oneEdit(b, a);
  }
  // Skip the shared prefix so we only need to check the text after the first mismatch.
  let i = 0;
  while (i < a.length && a[i] === b[i]) {
    i++;
  }
  // A length difference of one allows a single missing or extra character.
  if (b.length === a.length + 1) {
    return a.slice(i) === b.slice(i + 1);
  }
  // Equal-length CINs can differ by one replacement or a swap of neighboring characters.
  return (
    a.length === b.length &&
    i < a.length &&
    (a.slice(i + 1) === b.slice(i + 1) ||
      (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)))
  );
}

// Use the same spelling rules for typed text and stored names so "Pvt. Ltd." matches "Private Limited".
function normalize(s) {
  return s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[.']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\bpvt\b/g, 'private')
    .replace(/\bltd\b/g, 'limited');
}

// Keep common terms for exact names and scoring, but leave them out of the main keyword search.
const legal = (w) => ['india', 'private', 'limited'].includes(w);

// Build a rough sound key from the first letter and remaining consonants for weak suggestions.
const sound = (w) =>
  w[0] +
  w
    .slice(1)
    .replace(/ph/g, 'f')
    .replace(/[aeiouh]/g, '')
    .replace(/(.)\1+/g, '$1');

// Build reusable lookups once. The returned search function keeps access to them between searches.
function createSearch(rows) {
  // Look up rows by CIN in ids and keep a separate entry in names for each current or former name.
  // Group name variations in index, words in vocab and acronyms in initials.
  const ids = new Map(),
    names = [],
    index = new Map(),
    vocab = new Map(),
    initials = new Map();

  // Several companies can share a key. A Set keeps each distinct value once under that key.
  function add(map, key, val) {
    if (!map.has(key)) {
      map.set(key, new Set());
    }
    map.get(key).add(val);
  }

  // Use the CIN as the unique company identifier because registered names can repeat.
  for (const r of rows) {
    const id = r.company_number;
    if (!id || ids.has(id)) {
      throw Error('Missing or duplicate company number');
    }
    ids.set(id, r);

    // Link both names to the same record and remember which field matched for the results page.
    for (const field of ['name', 'old_name']) {
      if (!r[field]) {
        continue;
      }
      const full = normalize(r[field]),
        words = full.split(' '),
        core = words.filter((w) => !legal(w));
      const entry = { r, field, full, words, core };
      names.push(entry);
      // Count distinct companies using each word, even if it appears in both names.
      for (const w of words) {
        add(vocab, w, id);
      }
      // Index the full name, its joined form and a shorter form such as "manthanlogistics".
      for (const key of [full, words.join(''), core.join('')]) {
        add(index, key, entry);
      }
      // Keep all initials, including the legal terms, so "MLPL" finds Manthan Logistics Private Limited.
      add(initials, words.map((w) => w[0]).join(''), entry);
    }
  }

  // Give rarer words more influence on the score using inverse document frequency (IDF).
  const weight = (w) => 1 + Math.log((rows.length + 1) / (1 + vocab.get(w).size));

  // Use states and display spellings from the CSV as the dictionary for query corrections.
  const states = [...new Set(rows.map((r) => r.state))];
  const labels = new Map();
  for (const e of names) {
    for (const w of e.words) {
      if (!legal(w)) {
        labels.set(w, w[0].toUpperCase() + w.slice(1));
      }
    }
  }

  // Extract a typed state. For "Manthan Telangana", search the name "Manthan" within Telangana.
  function parse(raw) {
    const q = normalize(raw),
      parts = q.split(' ');
    let pick = null;
    // Leave long input, possible CINs and indexed names intact for the main search.
    if (q.length > 100 || /\d/.test(q) || index.has(q)) {
      return { text: raw };
    }

    // Check both single words and adjacent pairs so names such as "Uttar Pradesh" stay together.
    for (let i = 0; i < parts.length; i++) {
      for (let n = 1; n <= 2 && i + n <= parts.length; n++) {
        const chunk = parts.slice(i, i + n),
          frag = chunk.join('');
        // Avoid treating short fragments or known company words as a location.
        if (frag.length < 3 || chunk.some((w) => legal(w) || labels.has(w))) {
          continue;
        }
        // A literal match inside a company word takes priority over a guessed state spelling.
        const exactWord = [...labels.keys()].some((w) => w.includes(frag));
        for (const state of states) {
          const joined = normalize(state).replaceAll(' ', '');
          const exact = frag === joined,
            literal = joined.includes(frag);
          // Compare against the best part of the state so "uttr" can match "Uttar Pradesh".
          const d = literal ? 0 : distance(frag, joined, true);
          // Longer fragments allow more mistakes. Three-letter fragments must match literally.
          const limit = frag.length >= 10 ? 3 : frag.length >= 7 ? 2 : frag.length >= 4 ? 1 : 0;
          if (!literal && (exactWord || initials.has(q) || d > limit)) {
            continue;
          }

          // Score exact states, literal fragments and approximate spellings. Give a bonus when
          // a two-word state candidate covers the entire query.
          const rank = exact
            ? 150
            : (literal ? 100 + frag.length : 70 + frag.length - 4 * d) +
              (n === 2 && parts.length === 2 ? 40 : 0);
          // Keep the best state and pass the remaining words to the company search.
          if (!pick || rank > pick.rank) {
            pick = {
              rank,
              state,
              exact,
              literal,
              text: parts.filter((_, j) => j < i || j >= i + n).join(' '),
            };
          }
        }
      }
    }
    return pick || { text: raw };
  }

  // Run one search. A state typed into the box is an extra condition alongside the dropdown filters.
  return function search(query = '', filters = {}, mode = 'hybrid') {
    const raw = query.trim(),
      p = parse(raw),
      q = normalize(p.text);
    const out = base(p.text, { ...filters, queryState: p.state }, mode);

    // A short fragment can occur in more than one state. Remember the other literal matches.
    const extraStates = [];
    if (p.state && !q && !p.exact) {
      const key = normalize(raw).replaceAll(' ', '');
      for (const state of states) {
        if (state !== p.state && normalize(state).replaceAll(' ', '').includes(key)) {
          extraStates.push(state);
        }
      }
    }

    // Collect up to five distinct replacement queries for the "Did you mean?" links.
    const fixes = new Set();
    function offer(text) {
      if (text && normalize(text) !== normalize(raw) && fixes.size < 5) {
        fixes.add(text);
      }
    }
    // Preserve the company part when suggesting a corrected state.
    if (p.state && !p.exact) {
      offer([p.text, p.state].filter(Boolean).join(' '));
    }

    // Correct name queries using words from the directory. Handle numeric queries separately.
    if (q && !/\d/.test(q) && q.length <= 100) {
      const words = q.split(' ');
      const corrected = words.map((w) => {
        // Leave recognized words and very short inputs alone.
        if (legal(w) || labels.has(w) || w.length < 3) {
          return labels.get(w) || w;
        }
        // Rank possible spellings by the fewest edits to a matching fragment.
        const choices = [...labels.keys()]
          .map((v) => [v, distance(w, v, true)])
          .filter(([v, d]) => d <= (w.length >= 7 ? 2 : w.length >= 4 ? 1 : 0))
          .sort((a, b) => a[1] - b[1]);
        return labels.get(choices[0]?.[0]) || w;
      });
      // Reattach the state so clicking a suggestion keeps the original location.
      const suffix = p.state ? ' ' + p.state : '';
      offer(corrected.join(' ') + suffix);
      // Offer complete current or former names from the first 50 candidates as well.
      for (const r of [...out.results, ...out.suggestions].slice(0, 50)) {
        if (
          [
            'Similar spelling',
            'Partial name',
            'Initials',
            'Possible spelling',
            'Only some words match',
          ].includes(r.reason)
        ) {
          offer(r[r.field] + suffix);
        }
      }
    } else if (/\d/.test(q)) {
      // Let the user confirm a nearby CIN before switching to that company.
      for (const r of out.suggestions.slice(0, 3)) {
        offer(r.company_number);
      }
    }

    // A state-only lookup intentionally returns many rows. Label the state match and skip the tie warning.
    if (p.state && out.results.length) {
      if (!q) {
        out.ambiguous = false;
        for (const r of out.results) {
          r.reason = p.exact ? 'State' : p.literal ? 'Partial state' : 'Similar state spelling';
          r.field = 'state';
        }
      }
      out.decision = p.state + (q ? ' · ' + out.decision : '');
    }

    // A fragment such as "than" appears in both Manthan and Rajasthan. Search both interpretations.
    if (p.state && !q && !p.exact) {
      const key = normalize(raw).replaceAll(' ', '');
      const alsoNames = [...labels.keys()].filter((w) => w.includes(key));
      if (initials.has(key) || alsoNames.length || extraStates.length) {
        // Keep one result per CIN, preferring the name explanation when both routes find the same row.
        const combined = new Map();
        const merge = (items) =>
          items.forEach((r) => {
            if (!combined.has(r.company_number)) {
              combined.set(r.company_number, r);
            }
          });
        if (alsoNames.length || initials.has(key)) {
          merge(base(key, filters, mode).results);
          for (const word of alsoNames) {
            offer(labels.get(word));
          }
        }
        // Merge the primary state results and any other matching states.
        merge(out.results);
        for (const state of extraStates) {
          offer(state);
          merge(
            base('', { ...filters, queryState: state }, mode).results.map((r) => ({
              ...r,
              field: 'state',
              reason: 'Partial state',
            }))
          );
        }
        out.results = [...combined.values()];
        // The merged search succeeded, so discard failure messages from the first search.
        if (out.results.length) {
          out.decision =
            alsoNames.length || initials.has(key) ? 'Name or state fragment' : 'State fragment';
          out.recovery = [];
          out.hint = '';
          out.gap = null;
          out.ambiguous = false;
        }
      }
    }

    // Report an impossible capital range separately from a search with no matches.
    if (
      filters.minimum !== '' &&
      filters.maximum !== '' &&
      Number(filters.minimum) > Number(filters.maximum)
    ) {
      out.hint = 'Minimum capital exceeds maximum. Adjust either amount.';
    }
    // The interface uses remaining to clear a typed state while keeping the company name.
    return { ...out, fixes: [...fixes], state: p.state, remaining: p.text };
  };

  // Find and score candidates, apply filters and work out how to recover from an empty result.
  function base(query = '', filters = {}, mode = 'hybrid') {
    const raw = query.trim(),
      q = normalize(raw),
      compact = q.replaceAll(' ', ''),
      id = compact.toUpperCase();
    // Keep direct matches and possible alternatives separate throughout ranking.
    const hits = new Map(),
      alternatives = new Map();

    // When several matching rules find the same CIN, keep its highest score and the associated reason.
    function keep(map, r, score, reason, field = 'name') {
      const key = r.company_number,
        old = map.get(key);
      if (!old || old.score < score) {
        map.set(key, { ...r, score, reason, field });
      }
    }

    // Pass along the matched field so the page can explain a former-name match.
    function match(e, score, reason) {
      keep(hits, e.r, score, reason, e.field);
    }

    // An empty search browses the directory. Input that normalizes to nothing needs a hint instead.
    let hint = '';
    if (!raw) {
      rows.forEach((r) => keep(hits, r, 0, 'Browse'));
    } else if (!q || q.length > 100) {
      hint = 'Enter a shorter name or company number using letters or digits.';
    } else if (/\d/.test(id)) {
      // A digit routes the query to CIN matching. An exact CIN gets the highest score.
      if (ids.has(id)) {
        keep(hits, ids.get(id), 120, 'Exact CIN', 'company_number');
      } else if (id.length < 4) {
        hint = 'Enter at least four characters of the CIN.';
      } else {
        // Require at least four characters for partial CINs and prefer matching endings.
        for (const [cin, r] of ids) {
          if (cin.includes(id)) {
            keep(hits, r, cin.endsWith(id) ? 99 : 95, 'Partial CIN', 'company_number');
          } else if (
            mode !== 'exact' &&
            Math.abs(cin.length - id.length) <= 1 &&
            oneEdit(cin, id)
          ) {
            // A single edit in a CIN suggests a possible company but cannot confirm its identity.
            keep(alternatives, r, 80, 'CIN differs by one edit', 'company_number');
          }
        }
        hint = 'Check the company number or try the last six digits.';
      }
    } else {
      // Start with exact normalized names. Several different CINs can legitimately score 110.
      for (const e of index.get(q) || []) {
        if (e.full === q) {
          match(e, 110, 'Exact normalized name');
        }
      }

      // Count repeated query words once. Save legal terms for the final score.
      const tokens = [...new Set(q.split(' '))],
        keys = tokens.filter((w) => !legal(w));
      if (mode !== 'exact' && keys.length) {
        // Try names typed without spaces or without common legal terms.
        for (const e of index.get(compact) || []) {
          match(e, 100, 'Joined or shortened name');
        }
        // In hybrid mode, also check acronyms of at least three letters.
        if (mode === 'hybrid' && compact.length >= 3) {
          for (const e of initials.get(compact) || []) {
            match(e, 72, 'Initials');
          }
        }

        // Compare once per dictionary word, then reuse across all companies.
        const options = keys.map((k) => {
          // For each typed keyword k, map candidate dictionary words w to similarity scores.
          const m = new Map();
          for (const w of vocab.keys()) {
            if (legal(w)) {
              continue;
            }

            // Prefer the whole word, then a prefix of two or more letters, then a literal fragment.
            if (k === w) {
              m.set(w, 1);
            } else if (w.startsWith(k) && k.length >= 2) {
              m.set(w, 0.92);
            } else if (k.length >= 3 && w.includes(k)) {
              m.set(w, 0.84);
            } else if (k.length >= 4 || (keys.length > 1 && k.length === 3)) {
              // Allow two edits from seven letters onward and one for shorter eligible words.
              const limit = k.length >= 7 ? 2 : 1;
              // Skip the full edit calculation when the length difference already exceeds the limit.
              // The value 99 rules out a whole-word match while still allowing a fragment match.
              const d = Math.abs(k.length - w.length) <= limit ? distance(k, w) : 99;
              if (d <= limit) {
                // Scale the penalty by word length and discount fuzzy matches below exact matches.
                m.set(w, 1 - d / Math.max(k.length, w.length) - 0.08);
              } else if (k.length >= 4 && distance(k, w, true) <= limit) {
                // The user may have typed only part of a word and misspelled it, as in "logst".
                m.set(w, k.length === 4 ? 0.69 : 0.73);
              } else if (mode === 'hybrid' && k.length >= 5 && sound(k) === sound(w)) {
                // A similar sound alone is weak evidence. Keep it in the suggestion range.
                m.set(w, 0.51);
              }
            }
          }

          // For four letters, drop fuzzy fragments when a weaker match exists, as with "aero" and "agro".
          if (k.length === 4 && [...m.values()].some((v) => v < 0.69)) {
            for (const [word, value] of m) {
              if (value === 0.69) {
                m.delete(word);
              }
            }
          }

          // If a score reaches the literal-fragment threshold, remove all weaker guesses for this keyword.
          if ([...m.values()].some((v) => v >= 0.84)) {
            for (const [word, value] of m) {
              if (value < 0.84) {
                m.delete(word);
              }
            }
          }
          return m;
        });

        // Score every current and former name against the keyword choices computed above.
        for (const e of names) {
          // Track weighted similarity, total weight, weakest match and the order of the chosen words.
          let sum = 0,
            total = 0,
            min = 1,
            first = -1,
            ordered = true;
          // A single company word can satisfy only one query keyword.
          const used = new Set();
          for (const opts of options) {
            let best = 0,
              chosen;
            for (const w of e.core) {
              if (!used.has(w) && opts.get(w) > best) {
                best = opts.get(w);
                chosen = w;
              }
            }
            // A missing keyword makes this entry eligible only for the alternatives list.
            if (!chosen) {
              min = 0;
              continue;
            }
            used.add(chosen);
            // Reversed word order is allowed, but it loses the order bonus.
            const pos = e.core.indexOf(chosen);
            if (pos < first) {
              ordered = false;
            }
            first = pos;
            // Rarer matched words carry more weight in hybrid mode.
            const wt = mode === 'hybrid' ? weight(chosen) : 1;
            sum += best * wt;
            total += wt;
            min = Math.min(min, best);
          }
          // Skip names that matched none of the requested keywords.
          if (!total) {
            continue;
          }

          // Scale the weighted average to 90 points. Add 2 for the original order.
          // Each requested legal term earns 2 points if present or costs 3 if missing.
          const suffix = tokens.filter(legal);
          const score =
            Math.round((90 * sum) / total) +
            (ordered ? 2 : 0) +
            suffix.reduce((s, w) => s + (e.words.includes(w) ? 2 : -3), 0);

          // If a keyword was missing, only suggest entries whose remaining matches were strong.
          if (!min) {
            if (used.size && sum / total >= 0.9) {
              keep(alternatives, e.r, 35 + used.size, 'Only some words match', e.field);
            }
          } else if (
            min < 0.6 ||
            (keys.length === 1 && keys[0].length <= 4 && min < 0.84 && min !== 0.69)
          ) {
            // Keep weak spellings and uncertain short queries out of the main results.
            keep(alternatives, e.r, score, 'Possible spelling', e.field);
          } else {
            // Explain whether the match used exact words, literal fragments or spelling corrections.
            match(
              e,
              score,
              min === 1
                ? 'All keywords'
                : keys.every((k) => e.core.some((w) => w.includes(k)))
                  ? 'Partial name'
                  : 'Similar spelling'
            );
          }
        }
      }

      // Choose a useful next step when the name search returns nothing.
      if (!keys.length) {
        hint = 'Add a distinctive word such as Manthan or Logistics.';
      } else if (compact.length < 2) {
        hint = 'Type at least two letters.';
      } else {
        hint = 'Try fewer words, an earlier name or part of the CIN.';
      }
    }

    // Both a typed state and a selected state can be active. Ignore empty controls.
    const active = ['state', 'status', 'year', 'minimum', 'maximum', 'queryState'].filter(
      (k) => filters[k] != null && filters[k] !== ''
    );
    // Every active filter must pass. Recovery can skip one filter to measure its effect.
    // Convert capital strings to numbers for inclusive comparisons and take the year from the date.
    const passes = (r, skip) =>
      active.every(
        (k) =>
          k === skip ||
          (k === 'minimum'
            ? +r.paid_up_capital_inr >= +filters[k]
            : k === 'maximum'
              ? +r.paid_up_capital_inr <= +filters[k]
              : k === 'queryState'
                ? r.state === filters[k]
                : (k === 'year' ? r.incorporated.slice(0, 4) : r[k]) === String(filters[k]))
      );

    // Sort by descending score, then break ties consistently by name and CIN.
    const sort = (a, b) =>
      b.score - a.score ||
      a.name.localeCompare(b.name) ||
      a.company_number.localeCompare(b.company_number);
    // Retain the unfiltered matches to tell a missing company from a filter conflict.
    const all = [...hits.values()].sort(sort),
      results = all.filter((r) => passes(r));

    // When filters hide all hits, try removing each one in turn and count how many rows return.
    const recovery = [];
    if (!results.length && all.length) {
      for (const k of active) {
        const count = all.filter((r) => passes(r, k)).length;
        if (count) {
          recovery.push({ remove: k, count });
        }
      }
      // If no single change helps, let the user clear all filters.
      if (!recovery.length) {
        recovery.push({ remove: 'all', count: all.length });
      }
      hint = 'Selected filters exclude every match.';
    }

    // Offer weaker alternatives only when the original search found no direct matches at all.
    const suggestions = all.length
      ? []
      : [...alternatives.values()].filter((r) => passes(r)).sort(sort);

    // Warn users when the two best remaining scores are within four points of each other.
    const gap = results.length > 1 ? results[0].score - results[1].score : null;
    const ambiguous = gap !== null && gap <= 4;

    // Return the ranked lists and the information the interface needs for its messages.
    return {
      results,
      suggestions,
      recovery,
      gap,
      ambiguous,
      hint: results.length ? '' : hint,
      decision: !raw
        ? 'Browse'
        : !results.length
          ? 'No reliable match'
          : ambiguous
            ? 'Multiple close matches'
            : results[0].reason,
    };
  }
}

// Expose the same engine to Node tests. In the browser, the functions are already in the page.
if (typeof module !== 'undefined') {
  module.exports = { createSearch, normalize, distance };
}
