// ============================================================
// 1. THE ROBOTIC ARM MENU
// Each project is a block on the floor. When you choose one, the
// arm puts down what it's holding, drives along its track, and
// picks up the new block. The joint positions are the same ones
// the real arm uses in arduino/robot.ino.
// ============================================================

const projects = {
  arm: {
    title: "Voice-controlled robotic arm",
    text: "Say “pick” and it picks. Python and Arduino, built in a team of two."
  },
  complaints: {
    title: "Complaint Management System",
    text: "Log a complaint and follow it until it’s resolved. PHP and MySQL."
  },
  game: {
    title: "Skills Enablement card game",
    text: "Learn tech skills by playing cards. Won 2nd place at the Student Showcase."
  },
  tracker: {
    title: "Graduate Job Tracker",
    text: "Keep job applications and deadlines in one place. Live now and free to use."
  },
  aims: {
    title: "AIMS, stock control for shops",
    text: "I built the first charts dashboard, the filters and the reports."
  },
  ai: {
    title: "AI customer support desk",
    text: "AI suggests a reply and a person decides. My final-year project design."
  }
};
const names = Object.keys(projects); // ["arm", "complaints", ...]

const stage = document.getElementById("stage");
const buttons = document.getElementById("project-buttons");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Saved positions, in degrees
const POSE_UP   = { shoulder: 120, elbow: 60, wrist: 90 };
const POSE_PICK = { shoulder: 85,  elbow: 95, wrist: 100 };
const GRIP_OPEN = { grip: 70 };
const GRIP_CLOSED = { grip: 120 };

const FLOOR = 238;        // height of the floor in the drawing
const REACH = 158;        // how far in front of its base the arm picks things up
const BLOCK = 40;         // size of a block

const arm = { x: 0, ...POSE_UP, ...GRIP_OPEN }; // where everything is now
let blockX = [];          // where each block sits
let held = null;          // which project the arm is holding
let wanted = null;        // which project it has been asked for
let busy = false;
let visitorHasChosen = false;


// ---------- Layout ----------

// On wide screens each block sits above its own button.
// On phones there's only room for one block at a time.
function isSmall() {
  return stage.clientWidth < 860;
}

function measure() {
  const width = stage.clientWidth;
  stage.setAttribute("viewBox", `0 0 ${width} 250`);
  const left = stage.getBoundingClientRect().left;
  blockX = [...buttons.children].map((button) => {
    if (isSmall()) return Math.min(width - 50, 270);
    const box = button.getBoundingClientRect();
    return box.left + box.width / 2 - left;
  });
}


// ---------- Drawing ----------

// Find the end of a line that starts at a point
function endPoint(from, length, degrees) {
  const radians = degrees * Math.PI / 180;
  return { x: from.x + length * Math.cos(radians), y: from.y - length * Math.sin(radians) };
}

function draw() {
  // Work out where each joint is
  const angle1 = arm.shoulder - 30;
  const angle2 = angle1 - (arm.elbow - 60) - 45;
  const angle3 = angle2 - (arm.wrist - 90) - 45;
  const shoulder = { x: arm.x, y: FLOOR - 50 };
  const elbow = endPoint(shoulder, 95, angle1);
  const wrist = endPoint(elbow, 104, angle2);
  const hand = endPoint(wrist, 29, angle3);
  const grab = endPoint(hand, 28, angle3);

  const line = (a, b, name) => `<line class="${name}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
  const joint = (p, size) => `<circle class="joint" cx="${p.x}" cy="${p.y}" r="${size}"/>`;

  const blocks = names.map((name, i) => {
    if (isSmall() && name !== (held || wanted || names[0])) return "";
    const centre = name === held ? grab : { x: blockX[i], y: FLOOR - BLOCK / 2 };
    return `<rect class="block" x="${centre.x - BLOCK / 2}" y="${centre.y - BLOCK / 2}" width="${BLOCK}" height="${BLOCK}" rx="4"/>`;
  }).join("");

  const gap = 31 - 9 * (arm.grip - 70) / 50; // the claw closes as the grip angle grows

  stage.innerHTML = `
    ${blocks}
    <rect class="body" x="${arm.x - 46}" y="${FLOOR - 26}" width="92" height="18" rx="5"/>
    <rect class="body" x="${arm.x - 22}" y="${FLOOR - 50}" width="44" height="30" rx="4"/>
    <circle class="wheel" cx="${arm.x - 28}" cy="${FLOOR - 8}" r="8"/>
    <circle class="wheel" cx="${arm.x + 28}" cy="${FLOOR - 8}" r="8"/>
    <polyline class="wire" points="${arm.x - 14},${FLOOR - 40} ${shoulder.x - 15},${shoulder.y - 20} ${elbow.x - 13},${elbow.y - 5} ${wrist.x},${wrist.y - 13}"/>
    ${line(shoulder, elbow, "link")}
    ${line(elbow, wrist, "link")}
    ${line(wrist, hand, "link thin")}
    <path class="claw" d="M 40 ${-gap + 6} H 14 L 0 0 L 14 ${gap - 6} H 40" transform="translate(${hand.x} ${hand.y}) rotate(${-angle3})"/>
    ${joint(shoulder, 12)}${joint(elbow, 11)}${joint(wrist, 9)}`;
}


// ---------- Moving ----------

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

// Move each part a little every frame until it reaches its target
async function moveTo(targets, speed = 3) {
  const parts = Object.keys(targets);
  while (parts.some((part) => arm[part] !== targets[part])) {
    parts.forEach((part) => {
      const left = targets[part] - arm[part];
      arm[part] += reduceMotion ? left : Math.sign(left) * Math.min(Math.abs(left), speed);
    });
    draw();
    if (!reduceMotion) await nextFrame();
  }
}

async function putDown() {
  await moveTo({ x: blockX[names.indexOf(held)] - REACH }, 16);
  await moveTo(POSE_PICK);
  held = null;
  await moveTo(GRIP_OPEN, 5);
  await moveTo(POSE_UP);
}

async function pickUp(name) {
  await moveTo({ x: blockX[names.indexOf(name)] - REACH }, 16);
  await moveTo(POSE_PICK);
  await moveTo(GRIP_CLOSED, 5);
  held = name;
  await moveTo(POSE_UP);
}

// Keep working until the arm holds the project that was asked for.
// If someone clicks again part-way through, it goes to the newest one.
async function work() {
  if (busy) return;
  busy = true;
  while (held !== wanted) {
    if (held) await putDown();
    else await pickUp(wanted);
  }
  busy = false;
}


// ---------- Choosing a project ----------

function choose(name) {
  wanted = name;
  document.getElementById("chosen-title").textContent = projects[name].title;
  document.getElementById("chosen-text").textContent = projects[name].text;
  document.getElementById("chosen-link").href = `#${name}`;
  [...buttons.children].forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.project === name));
  });
  work();
}

buttons.addEventListener("click", (event) => {
  const name = event.target.dataset.project;
  if (!name) return;
  visitorHasChosen = true;
  choose(name);
});

function placeArm() {
  measure();
  if (!busy) arm.x = blockX[held ? names.indexOf(held) : 0] - REACH;
  draw();
}
placeArm();
window.addEventListener("resize", placeArm);
document.fonts.ready.then(placeArm); // button widths can change when the font loads

// Pick up the first project once, so visitors see how it works
setTimeout(() => { if (!visitorHasChosen) choose(names[0]); }, 1000);


// ============================================================
// 2. COMPLAINT SYSTEM SCREENSHOTS
// Shows the customer, agent or admin screen when you press a button.
// ============================================================
const screens = {
  customer: {
    alt: "Customer screen: one complaint with its details and a timeline of updates",
    caption: "Customers follow every update, and can only open their own complaints."
  },
  agent: {
    alt: "Support agent screen: the same complaint, with a form to change its status and add a note",
    caption: "Agents update the status and add notes, which go straight onto the timeline."
  },
  admin: {
    alt: "Admin screen: a table of every complaint, with a button to assign each one to an agent",
    caption: "Admins see every complaint and assign each one to an agent."
  }
};

const roleButtons = document.getElementById("role-buttons");

roleButtons.addEventListener("click", (event) => {
  const role = event.target.dataset.role;
  if (!role) return;

  const image = document.getElementById("role-image");
  image.src = `complaints-${role}.jpg`;
  image.alt = screens[role].alt;
  document.getElementById("role-caption").textContent = screens[role].caption;

  // Mark which button is switched on
  roleButtons.querySelectorAll("button").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.role === role));
  });
});
