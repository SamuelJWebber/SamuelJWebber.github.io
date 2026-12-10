# Fixtures for the follow-up tests

- `follow.mjs`: hand-written rows in the shape of NYC Open Data's 311 Service Requests, invented `TST` plates and
  made-up points. No real complaint, plate or person.
- `painted-face.jpg` (300 x 360 px, SHA-256 `43e5517115929a147b4c8d3f73bb59f37b9c3daa09634b4712a6e05286cac60e`): a crop
  (left 100, top 40, right 400, bottom 400) of the 500 px wide thumbnail of "Mona Lisa, by Leonardo da Vinci, from
  C2RMF retouched.jpg" on Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Mona_Lisa,_by_Leonardo_da_Vinci,_from_C2RMF_retouched.jpg,
  downloaded 2026-12-10. Commons marks the file public domain (licence `pd`, "Copyrighted: False", read from its API
  that day): the painting is about 500 years old and the photograph is a faithful reproduction of a two-dimensional
  work. It is used as a face the detector can find without putting a photo of a real person in this repository. The
  face sits at about x 75 to 200, y 70 to 215 in this crop.
