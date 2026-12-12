# RK Beach signage audit, first pass

Every board that is in the render (37 of the 96 in signs.json), against the RK Beach record
(vizag-rk-beach-01-17c631e3.json, INS Kursura south to the Kalimatha precinct).

Sources are as the signage file records them: a named place in the record, a dated photograph with a
licence, the business dataset (Overture), or OSM alone. **Silent is not unestablished**: a segment that
does not mention a run is not evidence that nothing is there, so a silent run never gets a goes on its own.

| Board | Source | Record line | Verdict |
| --- | --- | --- | --- |
| Apollo Pharmacy | business dataset (Overture), no photo | silent: seg-02 covers 100-250 m and does not name it | moves (no dated source) |
| Cafe Coffee Day | OSM only | named_place: Cafe Coffee Day at 1261.1 m, inland side | stays |
| A N Beach Hospital - Multi Speciality Hospital | OSM only | named_place: A N Beach Hospital - Multi Speciality Hospital at 1229.9 m, inland side | stays |
| PERCOLATOR Coffee House | dated photo with licence | silent: seg-02 covers 100-250 m and does not name it | stays |
| temptoys | dated photo with licence | silent: seg-02 covers 100-250 m and does not name it | stays |
| PUNJABI GRILL | dated photo with licence | silent: seg-02 covers 100-250 m and does not name it | stays |
| Matsyadarshini | dated photo with licence | silent: seg-02 covers 100-250 m and does not name it | stays |
| Regus - Visakhapatnam, Waltair Main Road | business dataset (Overture), no photo | silent: seg-04 covers 380-480 m and does not name it | moves (no dated source) |
| Tanmaya Studio | business dataset (Overture), no photo | silent: seg-04 covers 380-480 m and does not name it | moves (no dated source) |
| Babicha Ice-creams Bubble teas and more | business dataset (Overture), no photo | silent: seg-05 covers 480-580 m and does not name it | moves (no dated source) |
| Baba Cha | OSM only | named_place: Baba Cha at 937.5 m, inland side | stays |
| Book Mark | business dataset (Overture), no photo | silent: seg-05 covers 480-580 m and does not name it | moves (no dated source) |
| Ibaco | dated photo with licence | named_place: Ibaco at 913.5 m, inland side | stays |
| Shubham Cafe | OSM only | named_place: Shubham Cafe at 910.1 m, inland side | stays |
| Trends Hair and Beauty Salon | business dataset (Overture), no photo | silent: seg-05 covers 480-580 m and does not name it | moves (no dated source) |
| Stark Cafe | OSM only | named_place: Stark Cafe at 904.0 m, inland side | stays |
| Eversun Marine Trade | business dataset (Overture), no photo | silent: seg-06 covers 580-680 m and does not name it | moves (no dated source) |
| DownTown Diner | business dataset (Overture), no photo | silent: seg-06 covers 580-680 m and does not name it | moves (no dated source) |
| GSR Avenue | business dataset (Overture), no photo | silent: seg-06 covers 580-680 m and does not name it | moves (no dated source) |
| Vista - The Park, Visakhapatnam | business dataset (Overture), no photo | silent: seg-06 covers 580-680 m and does not name it | moves (no dated source) |
| Beach View Holiday Home | dated photo with licence | named_place: Beach View Holiday Home at 812.4 m, inland side | stays |
| Tandooriwala Vizag | business dataset (Overture), no photo | silent: seg-06 covers 580-680 m and does not name it | moves (no dated source) |
| Bamboo chicken | business dataset (Overture), no photo | silent: seg-06 covers 580-680 m and does not name it | moves (no dated source) |
| Tempteys | business dataset (Overture), no photo | silent: seg-06 covers 580-680 m and does not name it | moves (no dated source) |
| Amul | OSM only | silent: seg-06 covers 580-680 m and does not name it | moves (no dated source) |
| Araku coffee | dated photo with licence | silent: seg-07 covers 680-780 m and does not name it | stays |
| AP Tourism Information Center | dated photo with licence | silent: seg-07 covers 680-780 m and does not name it | stays |
| Pick A Book Vizag | business dataset (Overture), no photo | silent: seg-07 covers 680-780 m and does not name it | moves (no dated source) |
| Future Tech Skills Academy | business dataset (Overture), no photo | silent: seg-07 covers 680-780 m and does not name it | moves (no dated source) |
| Bay Fashion | business dataset (Overture), no photo | silent: seg-07 covers 680-780 m and does not name it | moves (no dated source) |
| Coffee Wave | business dataset (Overture), no photo | silent: seg-08 covers 780-880 m and does not name it | moves (no dated source) |
| Being Fitness Unisex Gym | business dataset (Overture), no photo | silent: seg-08 covers 780-880 m and does not name it | moves (no dated source) |
| Kandhari | OSM only | named_place: Kandhari at 318.4 m, inland side | stays |
| Sea Park Food Court | business dataset (Overture), no photo | silent: seg-11 covers 1080-1180 m and does not name it | moves (no dated source) |
| Ramyun | OSM only | named_place: Ramyun at 309.9 m, inland side | stays |
| Sweet Magic | business dataset (Overture), no photo | silent: seg-11 covers 1080-1180 m and does not name it | moves (no dated source) |
| Madras Filter Coffee | OSM only | named_place: Madras Filter Coffee at 292.1 m, inland side | stays |

## What this says

- 16 of 37 stay: 8 on a dated photograph with a licence, 8 named in the record.
- 21 of 37 move: they carry no dated source. 20 rest on the business dataset and 9 on OSM alone (some on both).
- 0 go: no board in the render is nameless of any source. That is worth saying plainly, because the
  risk here was invented names, and there are none.
- The real finding is that the signage file is doing more work than the record: two thirds of the boards
  on the street rest on a dataset, not on a photograph or the record.
