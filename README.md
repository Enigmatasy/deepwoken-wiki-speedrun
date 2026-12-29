# Deepwoken Wiki Speedrun

Race from one [Deepwoken Wiki](https://deepwoken.fandom.com/) article to another using only the links on the page. It's a static site, so there is nothing to build or install.

## [Play the game](https://enigmatasy.github.io/deepwoken-wiki-speedrun/)

## Make your own version

1. Click **Fork** at the top of this page.
2. In your fork, open **Settings > Pages**. Under **Branch**, pick `main` and `/ (root)`, then **Save**.
3. After a minute or two your copy is live at `https://<your-name>.github.io/deepwoken-wiki-speedrun/`.

The game's "About and fork" link is near the top of `index.html`. Point it at your fork if you like.

## How it plays

- **Surprise Me** (or **I'm Feeling Lucky Today**, a coin flip each time the page loads) picks a random race of two to four clicks. **Daily** is the same race for everyone, in either mode, and changes at midnight UTC.
- The clock stops while an article loads, so a slow connection doesn't cost you time.
- Going back counts as a click. The browser's Back button does the same as the game's.
- Navigation boxes (the link tables at the bottom of articles) are hidden unless you allow them.
- Your logbook is saved only in your own browser.

## Extra links

Click the medallion to switch between **Pathfinder** and **Vow of Iron**. Pathfinder adds links that are not on the wiki. They are amber with a dotted underline.

- **Pathfinder** (the default): every playable article can reach every other, so **Start at** and **Reach** are search boxes and you can type in any two.
- **Vow of Iron**: only the wiki's own links count. The boxes just show the race, and the game picks ones with a known route.

The added links are:

- **Pathfinder links**, four to six under each article's title. On their own they connect all 2,500 playable articles, so a race can be finished even if someone edits a link out of the wiki.
- **Mentions**: the first time an article names another article without linking it, the game links it.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `style.css`, `game.js` | The game |
| `scene.js` | The mist, the trident, the chains and the medallion. It pauses during races and whenever another window is in front |
| `data/graph.js` | Article names, which articles link to which, and the Pathfinder links (`extra`) |
| `favicon.svg` | Browser tab icon |

`data/graph.js` has the wiki's own links for only 868 of its 2,559 articles, as of 27 December 2026, because the wiki's bot protection stopped the download there. So the "shortest known route" may not be the true shortest. Articles themselves are always loaded live.

## Credits

Article content belongs to the Deepwoken Wiki's contributors and is available under [CC BY-SA](https://www.fandom.com/licensing). This is a fan project, not affiliated with Fandom or the makers of Deepwoken.
