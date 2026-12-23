const shots = {
  reference: "match the lower frame edge of the scene reference",
  navel: "show the head and torso down to the navel, with the lower frame edge just below the navel",
  waist: "show the head and torso down to the waistband, ending at the top of the hips",
  thigh: "show the person from head to mid-thigh, ending halfway between hips and knees",
  knee: "show the person from head to just below the knees",
  full: "show the entire body including shoes, with a small gap below the feet",
};

function readFraming({ shot = "thigh", headroom = "12" }) {
  if (typeof shot !== "string" || !Object.hasOwn(shots, shot)) return null;
  if (!["8", "12", "16", "20"].includes(headroom)) return null;
  return { shot, headroom: Number(headroom) };
}

function imageDirection({ shot, headroom }) {
  return [
    "For a person, prioritize this composition over the reference crop.",
    "Use the requested aspect ratio natively. With natural proportions, " + shots[shot] + ".",
    "Leave about " + headroom + "% of the total image height as continuous scene background between the top edge and the highest point of the hair or headwear.",
    "Adjust camera distance and aim together so both boundaries fit. No artificial borders or padding.",
    "Keep the head and gestures centered horizontally, away from the edges. Avoid a tight crop.",
  ].join(" ");
}

function flowDirection(framing) {
  const target = framing
    ? " Aim to " + shots[framing.shot] + " and maintain about " + framing.headroom + "% headroom."
    : "";
  return "In the opening camera sentence, preserve the actual starting image composition." +
    target + " Keep the full head and hair clear of the top edge throughout the video. Avoid upward drift, push-ins and automatic zoom. Keep gestures within the frame.";
}

module.exports = { readFraming, imageDirection, flowDirection };
