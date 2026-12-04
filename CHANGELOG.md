# Changelog

## 0.3.1

- **Fixed: the tabletop model could vanish for good after the headset was taken off and put back on.** Both hands at
  the headset were read as the two-hand "turn and resize" gesture. With hands that had just come into view the
  gesture could produce a size that is not a number, and "Bring model here" did not reset the size. Now: hands at
  the headset or at one point are not a gesture, no single frame can turn or resize the model by much, bad numbers
  are rejected, every frame checks that the model and the panels are somewhere real (and brings them back if not),
  and "Bring model here" also restores the normal size. When the headset goes back on, anything held is let go, and
  a tabletop model that is no longer near the viewer comes to them.
- **Diagrams are easier to see.** Stronger shear and moment colors, a more solid fill, thicker lines with a white
  edge behind them, a dark base line, and a soft backing behind the small tags, so they read against a light or a
  dark room.
- **See-through structure** (options panel and hand menu): members and steel shapes are drawn like glass.
- **Options panel** in four numbered parts (Scene, the scene's controls, Model, Panels and help), with rules between
  them; "Reset scene"; options that are off no longer look unavailable.

## 0.3.0

- **The structure stands on the table.** Beams rest on their supports on the table top and the frame on its bases
  (they used to float, with the diagrams under them). Shear and moment diagrams, and the influence line, are now
  above the structure. Reactions are drawn in front of the supports, with their values standing on the table.
  A beam's drawn deflection stops short of the table, and the slider says so when it does.
- **Panels can be moved.** A dark bar under the options panel and the guide: grab it and put the panel anywhere.
  It stays there. "Bring panels here" in the hand menu lays them out beside the viewer again.
- **Find my table** (passthrough): puts the model on the real table in front of the viewer, and asks the headset
  to scan the room if it has not done so.
- The model can be raised and lowered: thumbstick while holding its dark bar.
- New pictures and animations in the README.

## 0.2.1

The tabletop model could end up out of sight. Four ways that could happen are closed, and the app now says where
the model is.

- **A message finds the model.** If the model has been out of sight for three seconds, a line in front of the viewer
  says where it is (behind you, to your left, how far) and how to bring it back.
- **It no longer trails the head at the start.** The model used to follow the head for a moment and was then fixed
  wherever the viewer happened to be looking. Now it is put in front of the viewer on the first frame and stays there.
- **Life-size and back.** Returning to Tabletop after walking away used to send the model back to its old spot. It
  now comes to the viewer unless they are still standing at that spot.
- **Bring model here** only accepts a surface that faces up and is between knee and chest height (not a wall, a
  ceiling or a high shelf); otherwise the model is put straight in front.
- An anchor that the headset finishes making after the model has been moved again is discarded, so it cannot pull
  the model back to an earlier place.

## 0.2.0

Changes after the first session on a real Meta Quest 3.

- **The model always shows.** In passthrough the model used to stay hidden until it had been placed, and on a
  headset with no room scan that could leave nothing on screen. Now it appears at once, 75 cm in front of the
  viewer, and moves onto a table only if the headset reports one within reach. Nothing has to be placed by hand.
  **Bring model here** (panel, hand menu, or A / X) puts it where the viewer is looking.
- **Sharper picture.** The headset picture is drawn at 1.5 times the default size with no foveation (it was the
  default size with maximum foveation). Text on labels and panels is drawn at a higher resolution, and both are
  physically larger. `?sharp=` in the address sets the size by hand.
- **Options always in reach.** The options panel and the guide stay beside the viewer, left and right of the model,
  and follow if the viewer walks away or turns around.
- **Clearer menu.** Three numbered parts (scene, scene controls, view), full scene names, and a bar at the bottom
  that says what the control under the pointer does.
- **First-time help.** A "How to use it" card with the basic moves for hands or controllers and five things to try
  in each scene; handles pulse until they have been grabbed once; a short message says where things are; controllers
  buzz lightly on hover and press.
- **Virtual lab.** The bench is placed in front of the viewer, at a height that suits them.
- "Demo" is now called "Photo mode". The start page has two plain buttons: Start on my table, Start in the virtual lab.

## 0.1.0

First version: four scenes, passthrough and virtual lab, hands and controllers, verification against hand calculations.
