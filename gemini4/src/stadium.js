import * as THREE from 'three';
import { PITCH, TEAMS } from './constants.js';
import {
  createPitchTexture,
  createGoalNetTexture,
  createCrowdTexture,
  createAdBoardTexture,
  createFloodlightGlowTexture,
  createRibbonLedTexture,
  createJumbotronTexture,
} from './textures.js';

export function buildStadium(scene) {
  const stadiumGroup = new THREE.Group();
  stadiumGroup.name = 'StadiumRoot';

  const parts = {
    pitch: false,
    goals: 0,
    stands: 0,
    floodlights: 0,
  };

  // --- 1. Rich Floodlit Night Sky Dome ---
  const skyGeo = new THREE.SphereGeometry(260, 16, 10);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color('#050a18') },
      midColor: { value: new THREE.Color('#0d1c38') },
      horizonColor: { value: new THREE.Color('#1d355e') },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, max(h, 0.0)));
        col = mix(col, topColor, smoothstep(0.24, 0.85, max(h, 0.0)));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  stadiumGroup.add(skyDome);

  // Subtle starfield high in the night sky
  const starPositions = [];
  let sSeed = 991;
  const sRand = () => {
    sSeed = (sSeed * 16807) % 2147483647;
    return (sSeed - 1) / 2147483646;
  };
  for (let i = 0; i < 240; i++) {
    const theta = sRand() * Math.PI * 2;
    const phi = sRand() * Math.PI * 0.36;
    const r = 215;
    starPositions.push(
      r * Math.sin(phi) * Math.cos(theta),
      r * Math.cos(phi) + 12,
      r * Math.sin(phi) * Math.sin(theta)
    );
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xdbeafe,
    size: 1.15,
    transparent: true,
    opacity: 0.65,
    sizeAttenuation: true,
  });
  stadiumGroup.add(new THREE.Points(starGeo, starMat));

  // --- 2. Outer Stadium Ground Apron & Pitch ---
  const outerGroundGeo = new THREE.PlaneGeometry(240, 190);
  const outerGroundMat = new THREE.MeshLambertMaterial({
    color: '#101827',
  });
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.06;
  stadiumGroup.add(outerGround);

  // Dark emerald track surround just outside turf apron
  const surroundGeo = new THREE.PlaneGeometry(PITCH.length + 18, PITCH.width + 16);
  const surroundMat = new THREE.MeshLambertMaterial({
    color: '#143227',
  });
  const surroundMesh = new THREE.Mesh(surroundGeo, surroundMat);
  surroundMesh.rotation.x = -Math.PI / 2;
  surroundMesh.position.y = -0.025;
  stadiumGroup.add(surroundMesh);

  // Exact UV-matched pitch plane so painted lines align with physics coords
  const pitchTex = createPitchTexture();
  const planeLength = PITCH.length * (2048 / (2048 - 76 * 2));
  const planeWidth = PITCH.width * (1024 / (1024 - 58 * 2));
  const pitchGeo = new THREE.PlaneGeometry(planeLength, planeWidth);
  const pitchMat = new THREE.MeshLambertMaterial({
    map: pitchTex,
  });
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.name = 'StadiumPitch';
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.position.y = 0;
  stadiumGroup.add(pitchMesh);
  parts.pitch = true;

  // --- 3. Two 3D Goals with Posts, Crossbars & Translucent Nets ---
  const netTex = createGoalNetTexture();
  const postMat = new THREE.MeshLambertMaterial({
    color: '#f8fafc',
  });
  const goalNets = { home: null, away: null };

  const buildGoal = (side) => {
    // side = -1 (Home goal at -X, extends to -X - depth), +1 (Away goal at +X)
    const g = new THREE.Group();
    g.name = side < 0 ? 'GoalHome' : 'GoalAway';
    const xLine = side * PITCH.halfLength;
    const xBack = xLine + side * PITCH.goalDepth;
    const h = PITCH.goalHeight;
    const hw = PITCH.goalHalfWidth;
    const r = PITCH.goalPostRadius;

    // Two vertical goalposts
    const postGeo = new THREE.CylinderGeometry(r, r, h, 14);
    for (const zSign of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(xLine, h * 0.5, zSign * hw);
      post.castShadow = true;
      post.receiveShadow = true;
      g.add(post);

      // Rear angled support stanchions
      const backPost = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.72, r * 0.72, h * 0.94, 10),
        postMat
      );
      backPost.position.set(xBack, h * 0.47, zSign * hw);
      backPost.castShadow = true;
      g.add(backPost);

      // Top side depth bar
      const topSideBar = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.75, r * 0.75, PITCH.goalDepth, 10),
        postMat
      );
      topSideBar.rotation.z = Math.PI / 2;
      topSideBar.position.set((xLine + xBack) * 0.5, h, zSign * hw);
      g.add(topSideBar);

      // Ground side base bar
      const baseSideBar = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.65, r * 0.65, PITCH.goalDepth, 10),
        postMat
      );
      baseSideBar.rotation.z = Math.PI / 2;
      baseSideBar.position.set((xLine + xBack) * 0.5, 0.06, zSign * hw);
      g.add(baseSideBar);
    }

    // Crossbar
    const crossbarGeo = new THREE.CylinderGeometry(r, r, PITCH.goalWidth + r * 2, 14);
    const crossbar = new THREE.Mesh(crossbarGeo, postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(xLine, h, 0);
    crossbar.castShadow = true;
    g.add(crossbar);

    // Rear top & bottom bars
    const rearBarGeo = new THREE.CylinderGeometry(r * 0.7, r * 0.7, PITCH.goalWidth, 10);
    const rearTop = new THREE.Mesh(rearBarGeo, postMat);
    rearTop.rotation.x = Math.PI / 2;
    rearTop.position.set(xBack, h * 0.94, 0);
    g.add(rearTop);

    const rearBot = new THREE.Mesh(rearBarGeo, postMat);
    rearBot.rotation.x = Math.PI / 2;
    rearBot.position.set(xBack, 0.06, 0);
    g.add(rearBot);

    // Net meshes (back, left side, right side, top)
    const netGroup = new THREE.Group();
    const netMat = new THREE.MeshBasicMaterial({
      map: netTex,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const backNet = new THREE.Mesh(
      new THREE.PlaneGeometry(PITCH.goalWidth, h, 10, 6),
      netMat
    );
    backNet.rotation.y = Math.PI / 2;
    backNet.position.set(xBack, h * 0.5, 0);
    netGroup.add(backNet);

    const topNet = new THREE.Mesh(
      new THREE.PlaneGeometry(PITCH.goalDepth, PITCH.goalWidth, 4, 8),
      netMat
    );
    topNet.rotation.x = Math.PI / 2;
    topNet.position.set((xLine + xBack) * 0.5, h, 0);
    netGroup.add(topNet);

    for (const zSign of [-1, 1]) {
      const sideNet = new THREE.Mesh(
        new THREE.PlaneGeometry(PITCH.goalDepth, h, 4, 6),
        netMat
      );
      sideNet.position.set((xLine + xBack) * 0.5, h * 0.5, zSign * hw);
      netGroup.add(sideNet);
    }

    g.add(netGroup);
    if (side < 0) goalNets.home = { group: netGroup, ripple: 0, baseX: 0 };
    else goalNets.away = { group: netGroup, ripple: 0, baseX: 0 };

    stadiumGroup.add(g);
    parts.goals += 1;
  };

  buildGoal(-1);
  buildGoal(1);

  // --- 4. Four Corner Flags ---
  const cornerFlags = [];
  const poleMat = new THREE.MeshLambertMaterial({ color: '#f8fafc' });
  const flagMat = new THREE.MeshLambertMaterial({
    color: '#facc15',
    emissive: '#713f12',
    emissiveIntensity: 0.25,
    side: THREE.DoubleSide,
  });

  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0);
  flagShape.lineTo(0.85, -0.18);
  flagShape.lineTo(0, -0.42);
  flagShape.closePath();
  const flagGeo = new THREE.ShapeGeometry(flagShape);

  const cornerCoords = [
    [-PITCH.halfLength, -PITCH.halfWidth],
    [PITCH.halfLength, -PITCH.halfWidth],
    [PITCH.halfLength, PITCH.halfWidth],
    [-PITCH.halfLength, PITCH.halfWidth],
  ];
  for (const [cx, cz] of cornerCoords) {
    const fg = new THREE.Group();
    fg.position.set(cx, 0, cz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.7, 8), poleMat);
    pole.position.y = 0.85;
    pole.castShadow = true;
    fg.add(pole);

    const pennant = new THREE.Mesh(flagGeo, flagMat);
    pennant.position.set(0, 1.66, 0);
    fg.add(pennant);
    cornerFlags.push(pennant);
    stadiumGroup.add(fg);
  }

  // --- 5. Perimeter LED Ad Boards ---
  const adTex = createAdBoardTexture();
  const adMat = new THREE.MeshLambertMaterial({
    map: adTex,
    emissiveMap: adTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.52,
  });
  const adBackMat = new THREE.MeshLambertMaterial({ color: '#0f172a' });

  const addBoard = (w, h, d, x, y, z, rotY = 0) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      [adBackMat, adBackMat, adBackMat, adBackMat, adMat, adMat]
    );
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    stadiumGroup.add(mesh);
  };

  // North & South touchline LED boards
  addBoard(PITCH.length + 10, 1.25, 0.35, 0, 0.63, -(PITCH.halfWidth + 4.4), 0);
  addBoard(PITCH.length + 10, 1.25, 0.35, 0, 0.63, PITCH.halfWidth + 4.6, Math.PI);
  // West & East behind-goal LED boards
  addBoard(PITCH.width + 8.6, 1.25, 0.35, -(PITCH.halfLength + 5.2), 0.63, 0, Math.PI / 2);
  addBoard(PITCH.width + 8.6, 1.25, 0.35, PITCH.halfLength + 5.2, 0.63, 0, -Math.PI / 2);

  // Team dugouts along North touchline
  const dugoutMat = new THREE.MeshLambertMaterial({
    color: '#1e293b',
  });
  const glassMat = new THREE.MeshLambertMaterial({
    color: '#93c5fd',
    transparent: true,
    opacity: 0.32,
  });
  for (const dx of [-13, 13]) {
    const dug = new THREE.Group();
    dug.position.set(dx, 0, -(PITCH.halfWidth + 3.1));
    const bench = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.55, 1.1), dugoutMat);
    bench.position.set(0, 0.32, 0);
    dug.add(bench);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.16, 1.8), glassMat);
    roof.position.set(0, 2.0, -0.2);
    roof.rotation.x = 0.18;
    dug.add(roof);
    stadiumGroup.add(dug);
  }

  // --- 6. Tiered Stadium Stands with Procedural Crowd ---
  const crowdMixed = createCrowdTexture('mixed');
  const crowdHome = createCrowdTexture('home');
  const crowdAway = createCrowdTexture('away');

  const concreteMat = new THREE.MeshLambertMaterial({
    color: '#1e293b',
  });
  const roofMat = new THREE.MeshLambertMaterial({
    color: '#0f172a',
  });
  let ribbonTex = createRibbonLedTexture(TEAMS.home, TEAMS.away);
  const ribbonMat = new THREE.MeshBasicMaterial({
    map: ribbonTex,
    color: '#ffffff',
  });
  const crowdDecks = [];
  const roofLightMaterials = [];

  const buildStand = ({ name, length, x, z, rotY, crowdTex, tiers = 2, hasRoof = true }) => {
    const stand = new THREE.Group();
    stand.name = name;
    stand.position.set(x, 0, z);
    stand.rotation.y = rotY;

    const cTex = crowdTex.clone();
    cTex.needsUpdate = true;
    cTex.repeat.set(Math.max(2, Math.round(length / 26)), 1);
    const cMat = new THREE.MeshLambertMaterial({
      map: cTex,
      emissiveMap: cTex,
      emissive: new THREE.Color('#334155'),
      emissiveIntensity: 0.35,
    });

    // Concrete retaining front wall
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(length, 2.2, 0.8), concreteMat);
    frontWall.position.set(0, 1.1, 0);
    stand.add(frontWall);

    // Lower tier sloped crowd deck
    const lowerSlopeLen = 13.5;
    const lowerDeck = new THREE.Mesh(
      new THREE.PlaneGeometry(length, lowerSlopeLen),
      cMat
    );
    lowerDeck.rotation.x = -Math.PI * 0.34;
    lowerDeck.position.set(0, 5.4, -6.2);
    lowerDeck.receiveShadow = true;
    stand.add(lowerDeck);
    crowdDecks.push({ mesh: lowerDeck, baseY: 5.4, phase: parts.stands * 1.1 });

    // Lower backing block
    const lowerBack = new THREE.Mesh(
      new THREE.BoxGeometry(length, 8.8, 12.2),
      concreteMat
    );
    lowerBack.position.set(0, 4.4, -6.8);
    stand.add(lowerBack);

    // Glowing LED mid-tier fascia ribbon
    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(length, 0.72, 0.5), ribbonMat);
    ribbon.position.set(0, 9.2, -11.4);
    stand.add(ribbon);

    if (tiers >= 2) {
      // Upper tier sloped crowd deck
      const upperSlopeLen = 12.0;
      const upperDeck = new THREE.Mesh(
        new THREE.PlaneGeometry(length, upperSlopeLen),
        cMat
      );
      upperDeck.rotation.x = -Math.PI * 0.31;
      upperDeck.position.set(0, 13.8, -16.8);
      stand.add(upperDeck);
      crowdDecks.push({ mesh: upperDeck, baseY: 13.8, phase: parts.stands * 1.1 + 0.6 });

      const upperBack = new THREE.Mesh(
        new THREE.BoxGeometry(length, 18.0, 10.5),
        concreteMat
      );
      upperBack.position.set(0, 9.0, -17.8);
      stand.add(upperBack);
    }

    if (hasRoof) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 2, 0.85, 19.5), roofMat);
      roof.position.set(0, 20.4, -14.2);
      roof.rotation.x = 0.08;
      stand.add(roof);

      // Subtle glowing underside roof fascia strip
      const roofLightMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe' });
      roofLightMaterials.push(roofLightMat);
      const roofLight = new THREE.Mesh(
        new THREE.BoxGeometry(length, 0.3, 0.4),
        roofLightMat
      );
      roofLight.position.set(0, 19.3, -4.8);
      stand.add(roofLight);
    }

    stadiumGroup.add(stand);
    parts.stands += 1;
  };

  // North Stand (prominently visible in background of broadcast camera)
  buildStand({
    name: 'NorthStand',
    length: PITCH.length + 14,
    x: 0,
    z: -(PITCH.halfWidth + 7.2),
    rotY: 0,
    crowdTex: crowdMixed,
    tiers: 2,
    hasRoof: true,
  });

  // West Stand (behind Home Blue goal)
  buildStand({
    name: 'WestStand',
    length: PITCH.width + 12,
    x: -(PITCH.halfLength + 7.8),
    z: 0,
    rotY: Math.PI / 2,
    crowdTex: crowdHome,
    tiers: 2,
    hasRoof: true,
  });

  // East Stand (behind Away Red goal)
  buildStand({
    name: 'EastStand',
    length: PITCH.width + 12,
    x: PITCH.halfLength + 7.8,
    z: 0,
    rotY: -Math.PI / 2,
    crowdTex: crowdAway,
    tiers: 2,
    hasRoof: true,
  });

  // South Stand (behind camera, lower single-tier & set back so it never occludes broadcast camera)
  buildStand({
    name: 'SouthStand',
    length: PITCH.length + 14,
    x: 0,
    z: PITCH.halfWidth + 22.0,
    rotY: Math.PI,
    crowdTex: crowdMixed,
    tiers: 1,
    hasRoof: false,
  });

  // --- 6b. North Stand Roof Stadium Scoreboard Jumbotron ---
  const jumbotronGroup = new THREE.Group();
  jumbotronGroup.name = 'StadiumJumbotron';
  jumbotronGroup.position.set(0, 23.6, -(PITCH.halfWidth + 11.4));
  const jumboHousing = new THREE.Mesh(new THREE.BoxGeometry(20.6, 7.6, 1.2), roofMat);
  jumbotronGroup.add(jumboHousing);
  let jumboTex = createJumbotronTexture(TEAMS.home, TEAMS.away, [0, 0]);
  const jumboScreenMat = new THREE.MeshBasicMaterial({ map: jumboTex });
  const jumboScreen = new THREE.Mesh(new THREE.PlaneGeometry(19.6, 6.8), jumboScreenMat);
  jumboScreen.position.z = 0.65;
  jumbotronGroup.add(jumboScreen);
  stadiumGroup.add(jumbotronGroup);

  // --- 7. Four Tall Floodlight Towers with Glowing Fixtures ---
  const towerSteelMat = new THREE.MeshLambertMaterial({
    color: '#475569',
  });
  const headFrameMat = new THREE.MeshLambertMaterial({
    color: '#1e293b',
  });
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const glowTex = createFloodlightGlowTexture();

  const towerPositions = [
    { x: -(PITCH.halfLength + 9.5), z: -(PITCH.halfWidth + 9.5) },
    { x: PITCH.halfLength + 9.5, z: -(PITCH.halfWidth + 9.5) },
    { x: -(PITCH.halfLength + 9.5), z: PITCH.halfWidth + 11.5 },
    { x: PITCH.halfLength + 9.5, z: PITCH.halfWidth + 11.5 },
  ];

  const beamMat = new THREE.MeshBasicMaterial({
    color: '#dbeafe',
    transparent: true,
    opacity: 0.055,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glowSprites = [];

  for (let i = 0; i < towerPositions.length; i++) {
    const pos = towerPositions[i];
    const tower = new THREE.Group();
    tower.name = `FloodlightTower_${i + 1}`;
    tower.position.set(pos.x, 0, pos.z);

    // Tall tapered lattice mast
    const mastHeight = 31.5;
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.95, mastHeight, 8),
      towerSteelMat
    );
    mast.position.y = mastHeight * 0.5;
    tower.add(mast);

    // Concrete base pedestal
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.8, 2.2, 8),
      concreteMat
    );
    pedestal.position.y = 1.1;
    tower.add(pedestal);

    // Angled floodlight head pointing toward center of pitch
    const headPivot = new THREE.Group();
    headPivot.position.set(0, mastHeight + 0.4, 0);
    const angleToCenter = Math.atan2(-pos.x, -pos.z);
    headPivot.rotation.y = angleToCenter;

    const headTilt = new THREE.Group();
    headTilt.rotation.x = 0.52;

    const housing = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.6, 0.8), headFrameMat);
    headTilt.add(housing);

    // 4x2 glowing LED floodlight bulb matrix
    const bulbGeo = new THREE.BoxGeometry(1.35, 1.05, 0.22);
    for (let bx = 0; bx < 4; bx++) {
      for (let by = 0; by < 2; by++) {
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.set(-2.55 + bx * 1.7, -0.78 + by * 1.56, 0.44);
        headTilt.add(bulb);
      }
    }

    // Additive halo sprite for crisp floodlight bloom
    const glowSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: '#e0f2fe',
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    glowSprite.scale.set(18.5, 18.5, 1);
    glowSprite.position.set(0, 0, 0.9);
    headTilt.add(glowSprite);
    glowSprites.push(glowSprite);

    // Subtle volumetric light cone toward pitch
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(13.5, 34, 10, 1, true),
      beamMat
    );
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(0, 0, 17.5);
    headTilt.add(cone);

    headPivot.add(headTilt);
    tower.add(headPivot);

    stadiumGroup.add(tower);
    parts.floodlights += 1;
  }

  scene.add(stadiumGroup);

  // --- 8. Broadcast Stadium Lighting ---
  const hemiLight = new THREE.HemisphereLight('#b9d6ff', '#1b4328', 0.95);
  hemiLight.position.set(0, 50, 0);
  scene.add(hemiLight);

  // Primary crisp stadium floodlight (ground contact shadows used for fast WebGL)
  const mainLight = new THREE.DirectionalLight('#f8fbff', 1.85);
  mainLight.position.set(-34, 48, 28);
  mainLight.castShadow = false;
  scene.add(mainLight);

  // Cross-stadium fill floodlight so players are brightly rim-lit from all sides
  const fillLight = new THREE.DirectionalLight('#c7e2ff', 0.95);
  fillLight.position.set(38, 36, -30);
  scene.add(fillLight);

  const celebrationState = {
    active: false,
    timer: 0,
    primaryHex: '#38bdf8',
    accentHex: '#facc15',
  };

  function setRibbonTexture(newTex) {
    if (ribbonTex) ribbonTex.dispose();
    ribbonTex = newTex;
    ribbonMat.map = ribbonTex;
    ribbonMat.needsUpdate = true;
  }

  function setJumboTexture(newTex) {
    if (jumboTex) jumboTex.dispose();
    jumboTex = newTex;
    jumboScreenMat.map = jumboTex;
    jumboScreenMat.needsUpdate = true;
  }

  return {
    group: stadiumGroup,
    parts,
    triggerNetRipple(teamSide) {
      const target = teamSide === 'home' ? goalNets.home : goalNets.away;
      if (target) target.ripple = 1.0;
    },
    updateClubDisplay(homeClub, awayClub, score = [0, 0]) {
      if (!celebrationState.active) {
        setRibbonTexture(createRibbonLedTexture(homeClub, awayClub));
        setJumboTexture(createJumbotronTexture(homeClub, awayClub, score));
      }
    },
    triggerGoalCelebration(scoringTeam, scorerName, clubPrimary, clubAccent, score = [0, 0]) {
      celebrationState.active = true;
      celebrationState.timer = 2.7;
      celebrationState.primaryHex = clubPrimary || '#38bdf8';
      celebrationState.accentHex = clubAccent || '#facc15';

      const club = TEAMS[scoringTeam] || TEAMS.home;
      const bannerText = `${club.shortName} GOAL! ${scorerName || ''}`.trim();
      setRibbonTexture(createRibbonLedTexture(club, club, `GOAL!  ${club.name}!`));
      setJumboTexture(createJumbotronTexture(TEAMS.home, TEAMS.away, score, bannerText, clubPrimary));
    },
    stopGoalCelebration(homeClub, awayClub, score = [0, 0]) {
      celebrationState.active = false;
      celebrationState.timer = 0;
      ribbonMat.color.set('#ffffff');
      beamMat.color.set('#dbeafe');
      beamMat.opacity = 0.055;
      for (const rm of roofLightMaterials) rm.color.set('#e0f2fe');
      for (const gs of glowSprites) gs.scale.set(18.5, 18.5, 1);
      setRibbonTexture(createRibbonLedTexture(homeClub || TEAMS.home, awayClub || TEAMS.away));
      setJumboTexture(createJumbotronTexture(homeClub || TEAMS.home, awayClub || TEAMS.away, score));
    },
    update(dt, elapsed) {
      // Gently scroll perimeter LED ad boards & mid-tier stadium ribbon LEDs
      adTex.offset.x = (elapsed * 0.045) % 1;
      if (ribbonTex) {
        ribbonTex.offset.x = (elapsed * (celebrationState.active ? 0.24 : 0.06)) % 1;
      }

      // Flutter corner flags in evening stadium breeze
      for (let i = 0; i < cornerFlags.length; i++) {
        cornerFlags[i].rotation.y = Math.sin(elapsed * 4.2 + i * 1.4) * 0.34 + 0.25;
      }

      // Dynamic crowd wave + bouncy stadium celebration on goals
      if (celebrationState.active) {
        celebrationState.timer = Math.max(0, celebrationState.timer - dt);
        const flash = Math.sin(elapsed * 16) > 0;
        const activeHex = flash ? celebrationState.primaryHex : celebrationState.accentHex;
        ribbonMat.color.set(flash ? '#ffffff' : celebrationState.accentHex);
        beamMat.color.set(activeHex);
        beamMat.opacity = flash ? 0.11 : 0.065;
        for (const rm of roofLightMaterials) rm.color.set(activeHex);
        const glowPulse = flash ? 22.0 : 18.5;
        for (const gs of glowSprites) gs.scale.set(glowPulse, glowPulse, 1);

        // Animated crowd bounce across all tiered stands
        for (const deck of crowdDecks) {
          const bounce = Math.abs(Math.sin(elapsed * 10.5 + deck.phase)) * 0.55;
          deck.mesh.position.y = deck.baseY + bounce;
        }
      } else {
        // Subtle ambient crowd breathing & floodlight shimmer
        const shimmer = 0.052 + Math.sin(elapsed * 1.6) * 0.008;
        beamMat.opacity = shimmer;
        for (const deck of crowdDecks) {
          deck.mesh.position.y = deck.baseY + Math.sin(elapsed * 2.2 + deck.phase) * 0.05;
        }
      }

      // Animate goal net ripple after goal impact
      for (const key of ['home', 'away']) {
        const net = goalNets[key];
        if (net && net.ripple > 0.001) {
          net.ripple = Math.max(0, net.ripple - dt * 1.35);
          const wave = Math.sin(elapsed * 28) * 0.22 * net.ripple;
          net.group.scale.set(1 + Math.abs(wave) * 0.25, 1, 1 + wave * 0.14);
        } else if (net) {
          net.group.scale.set(1, 1, 1);
        }
      }
    },
  };
}
