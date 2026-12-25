# FileSure company search — conversation record

**Prepared for Abhinav Verma · 25 December 2026**

This record covers the FileSure conversation from the original brief through the GitHub Pages setup. User prompts are reproduced in order with minor formatting cleanup. Assistant replies are condensed. Repeated prompts are marked, and screenshots are described in words. This is not a verbatim export.

## Original brief

**Abhinav**

> People rarely type a company’s name the way it’s registered. Build a search page over our list of 600 made-up companies that finds the right one anyway. It should:
>
> - Find companies by name, old name or company number, even with a spelling mistake
> - Show enough to tell two similar companies apart
> - Filter by state and status
> - Make it clear when nothing matches, and what to try next.
>
> Above is the attached ps and a csv of companies, before starting the project what could we do to maximize the search efficiency even with spelling mistake and other errors. what parameters could we consider to Show enough to tell two similar companies apart and most importantly provide different approaches when nothing matches, and what to try next

**Assistant**

The analysis of `companies.csv` found 600 unique company numbers and 424 distinct registered names. There were 132 shared names covering 308 companies. Ninety companies had a former name, and 30 former-name entries matched a current registered name somewhere in the dataset.

Five companies shared the exact name *Manthan Logistics Private Limited*. Two were active in Telangana. Their dates and identifiers distinguished them.

| CIN | Incorporated | Paid-up capital |
| --- | --- | ---: |
| U16488TG1997PTC100685 | 23 Oct 1997 | ₹4.29 crore |
| U98736TG2000PTC157129 | 5 Dec 2000 | ₹3.28 crore |

Keep each CIN separate. Show the registered name, former name where available, CIN, state, status, incorporation date and paid-up capital. When a search fails, distinguish possible spelling errors, conflicting filters and missing records.

## Exploring errors and ambiguity

**Abhinav** *(submitted twice)*

> Find possible matching companies in my CSV. Name fragment: aero; state: any; approximate incorporation year: unknown.

**Assistant finding** *(the original turn was interrupted)*

No current or previous name contained “Aero”. “Agro” appeared in 54 current names and seven former names, covering 59 distinct CINs. This became a regression test. Show Agro as an alternative and let the user decide.

**Abhinav**

> what all will be considered for max search efficiency to be attained

**Assistant**

Test incomplete words, transpositions, extra or missing letters, abbreviations, punctuation, word order, initials and earlier names. Evaluate whether the intended company appears near the top, how often unrelated queries receive results and how fast searches run.

**Abhinav**

> sure and will multiplying the individual dataset entries enhance output?

**Assistant**

Keep one company record per CIN. Store predictable name variations as aliases. Generate larger sets of test queries separately so repeated records cannot distort ranking.

**Abhinav**

> in what ways will it enhance and in what ways will we have no effect

**Assistant**

Aliases can help with initials and common short forms. Normalization already handles case, spacing and punctuation. Adding copies cannot distinguish companies with identical names or supply missing facts. Excessive aliases increase false positives and may unfairly favor a company with more variations.

**Abhinav** *(referring to false positives and ranking conflicts)*

> what is the best way to approach this, scrap the web and find past meaningful solution approached by other companies or business for the same

**Assistant**

The research suggested keeping official names separate from generated aliases, searching former names, varying typo tolerance by word length, and showing uncertain corrections separately. References reviewed during the conversation included:

- [OpenCorporates company search](https://blog.opencorporates.com/2025/02/13/getting-started-with-the-opencorporates-api/) — name order, historical names and jurisdiction filters.
- [GLEIF search](https://www.gleif.org/en/lei-data/lei-search/about-lei-search/how-to-use-lei-search) — separate spelling suggestions.
- [Algolia](https://support.algolia.com/hc/en-us/articles/44853139185425-Why-are-typos-not-applying-to-synonyms) — why combining synonym expansion and typos creates irrelevant matches.
- [OpenSearch](https://docs.opensearch.org/latest/query-dsl/term/fuzzy/) — edit limits based on word length.
- [Splink](https://moj-analytical-services.github.io/splink/topic_guides/comparisons/term-frequency.html) — frequency-based weighting.
- [Dun & Bradstreet](https://docs.dnb.com/im/en-US/match/individual/overview/understanding_confidence_code) — field-level match evidence.
- [Veridion](https://docs.veridion.com/reference/how-the-company-matching-works) — identifier priority and explainability.

**Abhinav**

> whats the solution

**Assistant**

Normalize the query, retrieve candidates, score evidence, retain each CIN’s strongest match, apply filters and offer recovery actions. Benchmark the search engine before polishing the interface.

**Abhinav** *(clarifying the question)*

> for entity resolution

**Assistant**

The task is to link an incomplete query to identifiable companies. A shared alias may point to multiple CINs. When the best candidates have similar scores, present the competing records and let the user compare them. A scoring margin alone cannot establish identity.

## Building and testing

**Abhinav**

> for the entire context above, design a perfectly aligned model fulfillng the desired requirements, leave frontend for now, just build a basic one for testing, will approach building frontend later

**Assistant — V1**

Built a standalone JavaScript search engine and test page. Python and RapidFuzz had been considered during planning. The implemented version runs in a browser without a server or package installation. It uses rule-based ranking, token weights, adjacent-transposition matching, initials, and a simple phonetic heuristic. Scores are not calibrated probabilities.

### V1 benchmark reported during development

31,890 synthetic scenarios represented 23,472 distinct query-and-filter combinations. The target was counted as found in the top five when its CIN appeared among the first five direct results.

| Scenario | Target in top five |
| --- | ---: |
| Registered name | 600 / 600 |
| Former name | 90 / 90 |
| Full CIN | 600 / 600 |
| Last six CIN digits | 600 / 600 |
| Initials | 579 / 600 |
| Single typo | 9,504 / 9,600 |
| Two typos | 9,528 / 9,600 |
| Combined errors | 2,372 / 2,400 |

The reported 95th-percentile engine time was 2.88 ms, excluding rendering. The scenarios included repeats and some unchanged inputs. The two-typo group included some filtered searches. These figures apply to the earlier development benchmark. They do not establish final-version or real-user accuracy.

**Abhinav**

> few problems on searching state name no output is recieved, add states also in dataset to search directly, add filter for paid_up_capital_inr, also give other name of companies old or new if there and above try section give another section of did u mean with correct spelling and other near similar search approach to written text like uttr pardesh did u mean uttar pradesh

**Assistant — V2**

Indexed the ten existing state names. Added company-plus-state queries, minimum and maximum capital, visible former names and clickable spelling corrections. “Uttr pardesh” returned 70 Uttar Pradesh companies.

**Abhinav**

> i have one big doubt why in search query while typing half word like uttr nothing shows and while search uttr pardesh we come to see outputs?????

**Assistant**

V2 required either a literal prefix or a close match to the complete state name. “Uttr” failed both tests. Its distance to “uttarpradesh” was eight, while “uttr pardesh” was only two edits away. The untyped portion was being counted as an error.

**Abhinav**

> both prefix, intermediate and suffix should be consideres

**Assistant — V3**

Added approximate fragment matching, allowing the unmatched beginning or end of a target word to be ignored. “Utt”, “prad” and “desh” now retrieve Uttar Pradesh. “Than” occurs in both Manthan and Rajasthan, so the engine combines relevant records and removes duplicate CINs. All 252 distinct three-character fragment checks passed.

**Abhinav**

> Model is almost well working, but before making frontend 2 updates are needed, a drop down menu in paid up capital, rounded off to nearest 1000s or better while writing random amount option too and while typing keep highlighting words that are common in search outputs like i type utt so in output companies having utt part in name gets utt highlighted and like state name utt get highlighted

**Assistant — V4**

Added nine capital ranges in lakhs and crores alongside exact custom rupee inputs. Equal minimum and maximum values select one exact amount. Literal matches are highlighted in current and former names, state and CIN. The capital ranges covered all 600 records in the test.

## Frontend and release

**Abhinav**

> all good now!! for frontend, build a clean ui with a combination of a white shade as background, and a tone of dark brown or similar color along with Trebuchet MS (sans-serif) as font and try keeping corners sharp and less rounded also pay attention to the following instructions
>
> **Design counts as much as the code.** Design it as if it were going live on filesure.in tomorrow, for CAs, lawyers and business owners. We will judge:
>
> - How clear and pleasant it is to use, the first time, with no instructions
> - Layout, typography, spacing and colour
> - How it looks and works on a phone as well as on a laptop
> - What it shows when the input is empty, wrong, or very long

**Assistant — V5**

Built a warm-white and dark-brown interface with Trebuchet MS, compact phone listings, a desktop comparison table, saved companies, a details dialog, sorting, CSV export and pagination. An empty query displays the directory. Queries above 100 characters remain editable and receive an explanation. Automated interface checks used a simulated document. Live visual verification remained pending.

**Abhinav**

> only problem

*Screenshot showed dark dropdown text against a black menu during an Agro search.*

**Assistant — V5.1**

Updated the five dropdowns to use a light background, dark text and a contrasting selected option. The search code stayed unchanged.

**Abhinav**

> help me set my files vscode, push it to git and then host it to githubpages

**Assistant**

Prepared a static project folder and checked that the root page served the corrected HTML. The original plan was to open the extracted folder in VS Code, push to GitHub, and enable Pages. GitHub sign-in and access to the Windows desktop were unavailable during that attempt.

```text
filesure-search/
├── index.html
├── README.md
├── .gitignore
└── .nojekyll
```

**Abhinav**

> only problem

*The dropdown screenshot appeared again with the earlier HTML attached.*

**Assistant**

Provided the corrected standalone file under the name `index.html` for the VS Code project.

## Where the conversation ended

The local release package was prepared. A GitHub push and a live Pages URL were not confirmed in this conversation. The next step was to open the folder containing the corrected `index.html` in VS Code, publish the repository, then select the publishing branch and root folder in GitHub Pages settings.

**Abhinav**

> create a md file for my chats
