# Data sources, processing and reuse

The [MIT license](LICENSE) applies to original EarthShift code and documentation. Keep the following credits and license notices with copies of the study assets. The original providers have not been asked to endorse the interpretations in this app.

## Annual satellite signals

The AlphaEarth Foundations Satellite Embedding dataset is produced by Google and Google DeepMind.

- [Google Satellite Embedding V1, Annual](https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_SATELLITE_EMBEDDING_V1_ANNUAL) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- [TGE Labs distribution on Source Cooperative](https://source.coop/tge-labs/aef), accessed 17 December 2026. EarthShift uses the 2019 and 2022 observations for one block near Lake Mead, WGS 84 / UTM zone 11N.

EarthShift decoded and normalized 64-dimensional annual vectors at 10 m spacing. The overview shows the distance between the two unit vectors for each pixel, with display colors clipped at 0.2 and 1.3. A square's change score averages one minus the cosine similarity of paired vectors over 1,024 pixels. These two scales differ. Neither supplies a water classification.

The 10.24 km square block includes a 160 m margin on each side to the east and west. The searchable grid has 31 columns and 32 rows. IDs increase west to east from #0 in the northwest. Each 320 m square has 385 little-endian float32 values in the feature table, comprising two 64-value annual means, 256 spatially pooled values and a change score.

**Direction** compares the change vectors between annual means using cosine similarity. **Regional trend removed** first subtracts the average change across the southern six rows. That adjustment can remove genuine widespread changes. **Largest change** uses each candidate's change score. The minimum separation filters candidates by center distance. Ties favor the lower ID. The interactive search includes all 992 squares as possible references, including the 186 used to estimate the regional mean.

## Dated optical images

Contains modified Copernicus Sentinel data 2019 and 2022.

[Copernicus Sentinel legal notice](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice) · [Copernicus data terms](https://dataspace.copernicus.eu/terms-and-conditions) · [Earth Search](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a)

EarthShift cropped Sentinel-2 Level-2A green (B03) and near-infrared (B08) samples, applied the product calibration and masked them to pixels usable on both dates. Each view displays one band in grayscale with the same display range for both dates. A masked pixel means the comparison lacks usable data there.

| Square | Earlier scene | Later scene | Shared pixels | Qualifying cells | Control pixels |
| --- | --- | --- | ---: | ---: | ---: |
| #230 · B | S2B_11SPV_20190814_0_L2A | S2A_11SPV_20220803_0_L2A | 876/1,024 | 219/256 | 12/16 |
| #236 · A | S2B_11SQV_20190814_0_L2A | S2B_11SQV_20220818_0_L2A | 147/1,024 | 34/256 | 4/16 |

The checks require at least 205 qualifying cells and 13 usable control pixels. Each 20 m cell needs three of its four 10 m pixels. Both controls failed. At #236, small or negative reflectance sums also limited the water-index calculation. Registration and radiometric comparability remain unresolved. These images illustrate why a claim can fail validation. They supply no ground-truth labels for search.

## Lake gauge

The [U.S. Bureau of Reclamation, Lake Mead at Hoover Dam](https://www.usbr.gov/lc/region/g4000/hourly/mead-elv.html) publishes the month-end elevation table. The app stores the 37 readings from August 2019 through August 2022 as integer hundredths of a foot in [explorer.js](public/explorer.js). It plots the series and compares the endpoints. A change in elevation alone cannot tell us the area of exposed land within a particular square.

## Typeface

DM Sans. Copyright 2014 The DM Sans Project Authors (https://github.com/googlefonts/dm-fonts).

The font files embedded in [style.css](public/style.css) are distributed under the [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/). The stylesheet begins with the copyright and full license text. Preserve this notice when distributing the fonts.
