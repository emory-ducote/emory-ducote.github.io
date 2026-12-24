const menu = document.getElementById('menu');
const hamburgerBtn = document.getElementById('hamburgerBtn');
const bodyContent = document.getElementById('bodyContent');

const projects = [
  {
    title: 'Truckbot EKF',
    image: 'images/ekf_covariance.gif',
    imageDescription: 'ICM 20948 9-DoF IMU',
    page: 'truckbot_ekf',
    descriptionFile: 'projects/truckbot_ekf.md'
  },
  {
    title: 'Truckbot IMU',
    image: 'images/icm20948/axis_display.gif',
    imageDescription: 'ICM 20948 9-DoF IMU',
    page: 'truckbot_imu',
    descriptionFile: 'projects/truckbot_imu.md'
  },
  {
    title: 'Truckbot Encoders',
    image: 'images/encoder.gif',
    imageDescription: 'Truckbot Encoders',
    page: 'truckbot_encoders',
    descriptionFile: 'projects/truckbot_encoders.md'
  },
  {
    title: 'Drink Delivery Bot (WIP)',
    image: 'images/truckbot.gif',
    imageDescription: 'Drink Delivery Bot Delivering a Beverage',
    page: 'drink_delivery_bot',
    descriptionFile: 'projects/drinkbot.md'
  },
  {
    title: 'Radar Perception Pipeline',
    image: 'images/radar_detections.gif',
    imageDescription: 'Radar Tracks Post-Filtering',
    page: 'radar_pipeline',
    descriptionFile: 'projects/radar_perception_pipeline.md'
  },
  {
    title: 'Autonomous Racing Opponent Tracking',
    image: 'images/ekf.gif',
    imageDescription: 'Tracking EKF Output after combining Radar + LIDAR Estimate',
    page: 'perception_pipeline',
    descriptionFile: 'projects/opponent_tracking.md'
  },
  {
    title: 'RACECAR Dataset',
    image: 'images/racecar_dataset.gif',
    imageDescription: 'Different Sensor Streams on a Snippet of Data',
    page: 'project2',
    descriptionFile: 'projects/racecar_dataset.md'
  },
  {
    title: 'Futbot!',
    image: 'images/futbot.gif',
    imageDescription: 'Futbot Scoring a Goal',
    page: 'futbot',
    descriptionFile: 'projects/futbot.md'
  },
  {
    title: 'Chicken Battle',
    image: 'images/dodgeball_battle.gif',
    imageDescription: 'Robot Chicken Fight',
    page: 'chicken_battle',
    descriptionFile: 'projects/robot_chicken.md'
  },
  {
    title: 'Nixie Clock',
    image: 'images/nixie.gif',
    imageDescription: 'Tube Clock Testing Setup',
    page: 'nixie',
    descriptionFile: 'projects/nixie.md'
  },
  {
    title: 'Magnus Prusa i3 ',
    image: 'images/printer_printing.gif',
    imageDescription: "Magnus i3 Printing UVA's Logo",
    page: 'printer',
    descriptionFile: 'projects/printer.md'
  },
  {
    title: 'Side Notes',
    image: 'images/side_notes.png',
    imageDescription: 'Side Notes',
    page: 'side_notes',
    descriptionFile: 'projects/side_notes.md'
  }
];

const pages = {
  about: {
    title: `Hi there, I'm Emory`,
    content: `
      <p>I'm a <strong>robotics enthusiast</strong> who loves <strong>building</strong>, <strong>racing</strong>, and <strong>coding</strong> things that move. My journey has taken me from the <strong>University of Virginia</strong> to <strong>high-speed autonomous racing</strong> and now to <strong>underwater robotics research </strong>at UT Austin. I enjoy working on <strong>perception</strong>, <strong>planning</strong>, and <strong>control</strong> for robots, and I'm always looking for new ways to push technology forward.</p>
      <h2>Education</h2>
      <p><strong>University of Virginia</strong><br>
      <strong>Master of Computer Science (MCS)</strong>, Jan 2022 - May 2023<br>
      Certificate: <strong>Cyber-Physical Systems</strong><br>
      <strong>B.S. Computer Engineering</strong>, Aug 2018 - May 2022</p>
      <h2>Cavalier Autonomous Racing</h2>
      <p>I was the <strong>Radar Perception Lead</strong> for the <strong>Cavalier Autonomous Racing</strong> team, where I worked on <strong>radar object detection</strong> for an autonomous race car that hit speeds over <strong>120 mph</strong> in the <strong>Indy Autonomous Challenge</strong>. I tuned <strong>tracking filters</strong>, <strong>optimzied code</strong> for real-time racing, and helped the team get the most out of our sensors. <a href="http://autonomousracing.dev" target="_blank">Learn more</a></p>
      <h2>What I'm Up To Now</h2>
      <p><strong>Robotics Software Engineer</strong>, Applied Research Laboratories at <strong>UT Austin</strong> (July 2023 - Present)<br></p>
      <p>These days, I'm working on <strong> Unmanned Underwater Vehicles (UUVs) </strong> at ARLUT. In my free time I have also been working on an <strong> autonomous mobile robot </strong> to navigate around my apartment and bring me drinks on the couch. </p>
    `
  },
  projects: {
    title: 'Projects',
    content: `<div class="projects-grid">
      ${projects.map(p => p.page ? `
        <div class="project-item">
          <a href="#" class="project-link" data-project="${p.page}">
            <img src="${p.image}" alt="${p.title}" class="project-thumb">
            <div class="project-title">${p.title}</div>
          </a>
        </div>
      ` : `
        <div class="project-item" style="visibility:hidden;"></div>
      `).join('')}
    </div>`
  },
  login: {
    title: 'Login',
    content: `<p>Login form or authentication options go here.</p>`
  },
  resume: {
    title: 'Resume',
    content: `
      <div style="display:flex;flex-direction:column;align-items:center;">
        <iframe src="resume.pdf" width="200%" height="700px" style="border:1px solid #252525;max-width:2000px;"></iframe>
        <a href="resume.pdf" download style="margin-top:1.5rem;font-size:1.15rem;padding:0.7rem 1.5rem;background:#5b8dee;color:#fff;border-radius:6px;text-decoration:none;display:inline-block;font-family:inherit;font-weight:600;">Download PDF</a>
      </div>
    `
  }
};

function renderPage(page) {
  if (pages[page]) {
    bodyContent.innerHTML = `<h1>${pages[page].title}</h1>\n${pages[page].content}`;
    if (page === 'projects') {
      // Attach click listeners after DOM update
      document.querySelectorAll('.project-link').forEach(link => {
        link.onclick = function(e) {
          e.preventDefault();
          const proj = this.getAttribute('data-project');
          renderProjectPage(proj);
        };
      });
    }
  }
}

function renderProjectPage(proj) {
  const project = projects.find(p => p.page === proj);
  if (project) {
    fetch(project.descriptionFile)
      .then(res => res.text())
      .then(md => {
        // Use marked.js for full markdown rendering
        let html = window.marked ? window.marked.parse(md) : md;
        bodyContent.innerHTML = `
          <h1>${project.title}</h1>
          <div class="project-desc">${html}</div>
          <img src="${project.image}" alt="${project.title}" class="project-thumb project-thumb-large" style="margin-bottom:2rem;">
          <div class="image-caption">${project.imageDescription}</div>
          <button class="back-to-projects">Back to Projects</button>
        `;
        document.querySelector('.back-to-projects').onclick = () => renderPage('projects');
          if (window.hljs) {
            window.hljs.highlightAll();
          }
          // Trigger MathJax typesetting for LaTeX rendering
          if (window.MathJax && window.MathJax.typesetPromise) {
            window.MathJax.typesetPromise([bodyContent]);
          }
      });
  }
}

menu.addEventListener('click', (e) => {
  if (e.target.tagName === 'LI') {
    const page = e.target.getAttribute('data-page');
    renderPage(page);
    if (window.innerWidth < 900) {
      menu.classList.remove('open');
    }
  }
});

hamburgerBtn.addEventListener('click', () => {
  menu.classList.toggle('open');
});

window.addEventListener('click', (e) => {
  if (window.innerWidth < 900 && !menu.contains(e.target) && !hamburgerBtn.contains(e.target)) {
    menu.classList.remove('open');
  }
});

// On page load, check for hash and render project if present
window.addEventListener('DOMContentLoaded', () => {
  renderPage('projects');
  const hash = window.location.hash.replace('#', '');
  if (hash && projects.some(p => p.page === hash)) {
    renderProjectPage(hash);
  }
});

// Re-render when the hash changes so in-article links between pages work
window.addEventListener('hashchange', () => {
  const hash = window.location.hash.replace('#', '');
  if (hash && projects.some(p => p.page === hash)) {
    renderProjectPage(hash);
    window.scrollTo(0, 0);
  }
});
