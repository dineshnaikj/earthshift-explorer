# EarthShift Explorer

**Lake Mead fell 39.17 feet between two August readings. Does that prove the orange square on a satellite map dried out?**

[Try the first investigation](https://preview-qm3e--earthshift-explorer.amplify.app/#lesson=1) · [Explore the map](https://preview-qm3e--earthshift-explorer.amplify.app/#q=480) · [Teacher handout](TEACHER-GUIDE.md) · [Data and credits](DATA-SOURCES.md)

EarthShift is a classroom activity about reading evidence. Students choose a caption, check whether an image belongs to the right location, then reverse a search to see why the highest score can still be negative. The app runs in a browser without an account.

## Try it in two minutes

| Investigation | What to do | What to watch for |
| --- | --- | --- |
| [1 · The shoreline](https://preview-qm3e--earthshift-explorer.amplify.app/#lesson=1) | Slide between the August 2019 and August 2022 readings. Choose a caption for square #230. | The gauge measures lake elevation at Hoover Dam. The square's score has no units. |
| [2 · The location](https://preview-qm3e--earthshift-explorer.amplify.app/#lesson=2) | Compare the IDs on the two tiles. | Which square has images for both dates? |
| [3 · The reversal](https://preview-qm3e--earthshift-explorer.amplify.app/#lesson=3) | Select **Reverse years**. Read the sign of the winning score. | Only the reference changes time order. The 871 candidates stay in the original order. |

Use **Share question** to send a clean start and **Share view** to share the current view, including an explanation when one is open. **Save notes** includes the answer key.

## Go beyond the questions

- **Explore** covers 992 selectable 320 m squares near Lake Mead. Warm colors show larger differences between annual satellite signals. Focus the map and use the arrow keys to move, G to toggle the grid and 0 to fit the region.
- **Search lab** compares three rankings. One uses change size alone, one compares the direction of change, and one removes a regional average before comparing directions. Try [the reversed search](https://preview-qm3e--earthshift-explorer.amplify.app/#q=480&method=D&rev=1&radius=2000&rank=1&view=search).
- **Evidence** shows dated, single-band images at just two sites. Check the displayed site ID before drawing a conclusion. [Inspect the second site](https://preview-qm3e--earthshift-explorer.amplify.app/#q=480&method=mean&rev=1&radius=960&rank=3&view=evidence&site=236&band=nir&split=51).

**Both image pairs failed quality checks.** The map cannot establish local water loss or its cause. A similarity score compares satellite patterns. Environmental agreement between search results remains unverified.

## Run locally

Clone the repository or download and extract the source ZIP. From its root, use Python 3.10 or later.

```sh
git clone https://github.com/dineshnaikj/earthshift-explorer.git
cd earthshift-explorer
python3 -m http.server 4173 --bind 127.0.0.1 --directory public
```

Open [localhost on port 4173](http://127.0.0.1:4173/) in a modern browser. Press Ctrl+C to stop the server. All five runtime files live in [public/](public/), including the study data and fonts. No package installation, API key or cloud account is required to run it.

## Test and package

Use Node.js 24 and Python 3.10+. The commands use only their standard libraries.

```sh
npm test
npm run verify
npm run build
```

- [Tests](tests/explorer.test.mjs) check map coordinates, 37 gauge values, optical coverage, shared links and the reversal. An independent calculation checks 59,520 ranked entries across the 992 references, two distance limits, both time orders, three methods and five ranks.
- `npm run verify` checks the original M3 file contents against [M3.sha256](M3.sha256). Expect this check to flag edits. The manifest records [the published app commit](https://github.com/dineshnaikj/earthshift-explorer/commit/b45dd3d234aa49425d96e579f212bf6a5d536bb1).
- `npm run build` packages the current five assets in `dist/EarthShift-Explorer.zip` and verifies the extracted bytes. To compare another flat release ZIP, run `python3 scripts/release.py --compare /path/to/release.zip`.

For a browser check, complete the three investigations, reopen a shared explanation in a new tab and inspect the image dates in Evidence. Repeat on a narrow screen. The automated numerical tests do not exercise layout.

## How it works

[explorer.js](public/explorer.js) computes exact rankings in the browser over precomputed descriptors in [data.js](public/data.js). A URL fragment stores a lesson or map selection. The public source covers the app and its packaged study data. Reprocessing satellite archives is outside this repository.

The live preview uses AWS Amplify static hosting in Mumbai. The AWS Amplify skill in the AWS Agent Toolkit helped guide the static build and prebuilt deployment. The ZIP places `index.html` at its root. Building the ZIP performs no deployment.

## License and attribution

[MIT](LICENSE) covers the original EarthShift code and documentation. The study data and embedded DM Sans fonts retain their own notices. See [data sources, processing and reuse](DATA-SOURCES.md).

The AlphaEarth Foundations Satellite Embedding dataset is produced by Google and Google DeepMind. Contains modified Copernicus Sentinel data 2019 and 2022. Lake elevations come from the U.S. Bureau of Reclamation.
