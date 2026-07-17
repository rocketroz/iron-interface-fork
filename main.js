/*
Different hand motion to control wave intensity
Hand motion to switch colors
Blur shader?
*/

// main.js
const patterns = [createGrid, createSphere, createSpiral,
    createHelix, createTorus, createGalaxy, createWave,
    createSupernova, createFlower, createVoronoi, createVortex,
    createMobius, createKleinBottle, createFractalTree,];
    
const patternNames = ["Cube", "Sphere", "Spiral",
    "Helix", "Donut", "Galaxy", "Wave",
    "Supernova", "Flower", "Cluster", "Vortex",
    "Mobius", "Klein", "Tree",
];

let hands;
let handDetected = false; // Flag if *any* hand is detected
let isLeftHandPresent = false;
let isRightHandPresent = false;
let leftHandLandmarks = null;
let rightHandLandmarks = null;

let targetCameraZ = 100; // Target Z position for smooth zoom - increased for wider view
const MIN_CAMERA_Z = 20;
const MAX_CAMERA_Z = 200;
const MIN_PINCH_DIST = 0.04; // Minimum distance between thumb and index for max zoom-in
const MAX_PINCH_DIST = 0.16; // Maximum distance for max zoom-out (adjust based on testing)

const clock = new THREE.Clock();

// Clap detection variables
let lastHandDistance = Infinity;
let handsComeCloser = false;
let handsMovingApart = false;
let lastClapTime = 0;
const MIN_HANDS_DISTANCE = 0.12; // Threshold for hands being close enough
const CLAP_COOLDOWN = 1500; // Cooldown between claps (ms)

let targetCameraAngleX = 0;   // Target horizontal rotation angle (radians) based on hand
let currentCameraAngleX = 0; // Current smoothed horizontal rotation angle
let initialHandAngle = null; // Store initial angle when right hand appears
const rotationSensitivity = 0.8; // Increased sensitivity for more noticeable rotation
const rotationSmoothing = 0.03; // Smoothing factor for rotation (lower = smoother)

let targetCameraAngleY = 0;   // Target vertical rotation angle (radians)
let currentCameraAngleY = 0;  // Current smoothed vertical rotation angle
const maxYAngle = Math.PI / 4; // Limit the vertical rotation to prevent flipping (45 degrees)
let initialHandYPosition = null; // Store initial Y position when right hand appears
const yRotationSensitivity = 0.5; // Sensitivity for Y rotation (lower than X for more control)

let canvasCtx, canvasElement, videoElement;
let scene, camera, renderer, particles;
let composer;
let bloomPass;
let chromaticAberrationPass;
let time = 0;
let currentPattern = 0;
let transitionProgress = 0;
let isTransitioning = false;
let gui;

const PARTICLE_COUNT_MIN = 5000;
const PARTICLE_COUNT_MAX = 50000;
const PARTICLE_COUNT_STEP = 1000;
const MAX_RENDER_PIXEL_RATIO = 1.5;

const params = {
    particleCount: 20000,
    transitionSpeed: 0.008,
    waveIntensity: 0.12,
    particleSize: 0.42,
    changePattern: function() {
        forcePatternChange();
    }
};

// --- START Execution ---
// Use DOMContentLoaded to ensure HTML is parsed and elements are available
function startExperience() {
    // Basic check for THREE core first
    if (typeof THREE === 'undefined') {
        console.error("THREE.js core library not found!");
        alert("Error: THREE.js library failed to load.");
        return;
    }
    
    // Proceed with initialization
    init();
    if (renderer) {
        animate();
    } else {
        console.error("Renderer initialization failed. Animation cannot start.");
    }
}

window.addEventListener('load', startExperience, { once: true });

// --- INIT THREE.JS ---
function init() {
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 1500);
    camera.position.z = targetCameraZ; // Starting with a wider default view

    try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (error) {
        console.error('WebGL renderer initialization failed.', error);
        setHudText('gesture-status', 'renderer: unavailable');
        return;
    }
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_RENDER_PIXEL_RATIO));

    const container = document.getElementById('container');
    if (container) {
    container.appendChild(renderer.domElement);
    } else {
    console.error("HTML element with id 'container' not found!");
    return;
    }

    particles = createParticleSystem(currentPattern);
    scene.add(particles);
    window.addEventListener('resize', onWindowResize);
    initGUI();
    initPatternControls();
    updateParticleCountHud();
    updatePatternHud(currentPattern);

    // --- Get references for drawing ---
    videoElement = document.querySelector('.input_video');
    canvasElement = document.querySelector('.output_canvas');
    if (canvasElement) {
        canvasCtx = canvasElement.getContext('2d');
    } else {
        console.error("Output canvas element not found!");
    }
    // ---

    setupBloom();
    setupHandTracking(); // Setup hand tracking last
}

// --- WINDOW RESIZE ---
function onWindowResize() {
    if (!camera || !renderer) return;

    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_RENDER_PIXEL_RATIO));

    // Update composer size if it exists
    if (composer) {
        composer.setSize(window.innerWidth, window.innerHeight);
    }

    if (chromaticAberrationPass) {
        chromaticAberrationPass.uniforms.resolution.value.set(window.innerWidth, window.innerHeight);
    }
}

// --- PATTERN CHANGE / TRANSITION ---
function forcePatternChange() {
    if (isTransitioning) {
    completeCurrentTransition(); // Finish current transition instantly
    }
    const nextPattern = (currentPattern + 1) % patterns.length;
    transitionToPattern(nextPattern);
}

function completeCurrentTransition() {
    if (!isTransitioning || !particles || !particles.geometry || !particles.userData.toPositions || !particles.userData.toColors) {
    // Clear transition state if data is missing or geometry invalid
    isTransitioning = false;
    transitionProgress = 0;
    if (particles && particles.userData) {
        delete particles.userData.fromPositions;
        delete particles.userData.toPositions;
        delete particles.userData.fromColors;
        delete particles.userData.toColors;
        delete particles.userData.targetPattern;
    }
    return;
    }

    const positions = particles.geometry.attributes.position.array;
    const colors = particles.geometry.attributes.color.array;

    // Ensure arrays are valid before setting
    if (positions && colors &&
    particles.userData.toPositions && particles.userData.toColors &&
    positions.length === particles.userData.toPositions.length &&
    colors.length === particles.userData.toColors.length) {
        positions.set(particles.userData.toPositions);
        colors.set(particles.userData.toColors);
        particles.geometry.userData.basePositions = new Float32Array(particles.userData.toPositions);
        particles.geometry.attributes.position.needsUpdate = true;
        particles.geometry.attributes.color.needsUpdate = true;
        currentPattern = particles.userData.targetPattern; // Update current pattern index
        updatePatternHud(currentPattern);
    } else {
    console.error("Transition data length mismatch or invalid data on completion!");
    }

    // Clean up transition data
    delete particles.userData.fromPositions;
    delete particles.userData.toPositions;
    delete particles.userData.fromColors;
    delete particles.userData.toColors;
    delete particles.userData.targetPattern;
    isTransitioning = false;
    transitionProgress = 0;
}

function transitionToPattern(newPattern) {
    if (!particles || !particles.geometry || !particles.geometry.attributes.position) return;

    const safePattern = ((Math.round(newPattern) % patterns.length) + patterns.length) % patterns.length;

    isTransitioning = true;
    const posAttr = particles.geometry.attributes.position;
    const colAttr = particles.geometry.attributes.color;

    const curPos = new Float32Array(posAttr.array);
    const curCol = new Float32Array(colAttr.array);

    const newPos = new Float32Array(curPos.length);
    const patternFn = patterns[safePattern];
    const count = params.particleCount;

    // Generate new positions
    for (let i = 0; i < count; i++) {
        const p = patternFn(i, count);
        newPos[i * 3] = p.x;
        newPos[i * 3 + 1] = p.y;
        newPos[i * 3 + 2] = p.z;
    }

    // Generate new colors
    const newCol = new Float32Array(curCol.length);
    const palette = colorPalettes[safePattern % colorPalettes.length];
    for (let i = 0; i < count; i++) {
        writePaletteColor(newCol, i * 3, palette, i, count, safePattern);
    }

    // Store transition data
    particles.userData.fromPositions = curPos;
    particles.userData.toPositions = newPos;
    particles.userData.fromColors = curCol;
    particles.userData.toColors = newCol;
    particles.userData.targetPattern = safePattern; // Store the target pattern index
    transitionProgress = 0; // Reset progress
    updatePatternHud(safePattern);
}


// --- Helper function to map a value from one range to another ---
function mapRange(value, inMin, inMax, outMin, outMax) {
    // Clamp value to input range
    value = Math.max(inMin, Math.min(inMax, value));
    return ((value - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin;
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function normalizeParticleCount(count) {
    const numericCount = Number(count);
    if (!Number.isFinite(numericCount)) return params.particleCount;

    const stepped = Math.round(numericCount / PARTICLE_COUNT_STEP) * PARTICLE_COUNT_STEP;
    return clamp(stepped, PARTICLE_COUNT_MIN, PARTICLE_COUNT_MAX);
}

function formatNumber(value) {
    return Number(value).toLocaleString('en-US');
}

function setHudText(id, text) {
    const element = document.getElementById(id);
    if (element && element.textContent !== text) {
        element.textContent = text;
    }
}

function updateParticleCountHud() {
    setHudText('particle-count', `${formatNumber(params.particleCount)} particles`);
}

function setGestureStatus(text) {
    setHudText('gesture-status', text);
}

function setVoiceStatus(text) {
    setHudText('voice-status', text);
}

function setAudioStatus(text) {
    setHudText('audio-status', text);
}

function updatePatternHud(index = currentPattern) {
    const safeIndex = ((index % patternNames.length) + patternNames.length) % patternNames.length;
    setHudText('active-pattern', patternNames[safeIndex]);

    const items = document.querySelectorAll('#patternList li');
    items.forEach((item, i) => {
        item.classList.toggle('is-active', i === safeIndex);
        item.setAttribute('aria-pressed', i === safeIndex ? 'true' : 'false');
    });
}

function selectPattern(index) {
    const safeIndex = ((index % patterns.length) + patterns.length) % patterns.length;
    const selectedPattern = isTransitioning && Number.isInteger(particles?.userData.targetPattern)
        ? particles.userData.targetPattern
        : currentPattern;
    if (safeIndex === selectedPattern) return;
    transitionToPattern(safeIndex);
}

function initPatternControls() {
    const items = document.querySelectorAll('#patternList li');
    items.forEach((item, index) => {
        item.setAttribute('role', 'button');
        item.setAttribute('tabindex', '0');
        item.setAttribute('aria-label', `Show ${patternNames[index]} pattern`);
        item.addEventListener('click', () => selectPattern(index));
        item.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                selectPattern(index);
            }
        });
    });

    window.addEventListener('keydown', event => {
        const target = event.target;
        if (target instanceof Element && (target.matches('input, button, select, textarea') || target.isContentEditable)) return;

        const selectedPattern = isTransitioning && Number.isInteger(particles?.userData.targetPattern)
            ? particles.userData.targetPattern
            : currentPattern;

        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
            event.preventDefault();
            selectPattern((selectedPattern + 1) % patterns.length);
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
            event.preventDefault();
            selectPattern((selectedPattern - 1 + patterns.length) % patterns.length);
        }
    });
}

function disposeParticleSystem(system) {
    if (!system) return;
    if (system.geometry) system.geometry.dispose();
    if (system.material) {
        if (system.material.map) system.material.map.dispose();
        system.material.dispose();
    }
}

function applyParticleCount(nextCount) {
    if (!scene) return;
    const normalizedCount = normalizeParticleCount(nextCount);
    const nextPattern = particles && particles.userData && particles.userData.targetPattern !== undefined
        ? particles.userData.targetPattern
        : currentPattern;

    params.particleCount = normalizedCount;
    completeCurrentTransition();

    if (particles) {
        scene.remove(particles);
        disposeParticleSystem(particles);
    }

    currentPattern = nextPattern;
    particles = createParticleSystem(currentPattern);
    scene.add(particles);
    transitionProgress = 0;
    isTransitioning = false;
    updateParticleCountHud();
    updatePatternHud(currentPattern);
}

function setWaveIntensity(value) {
    params.waveIntensity = clamp(value, 0, 1);
}

function setParticleSize(value) {
    params.particleSize = clamp(value, 0.1, 10);
    if (particles && particles.material) {
        particles.material.size = params.particleSize;
    }
}

function setCameraDistance(value) {
    targetCameraZ = clamp(value, MIN_CAMERA_Z, MAX_CAMERA_Z);
}

window.setVoiceStatus = setVoiceStatus;
window.setAudioStatus = setAudioStatus;
window.applyParticleCount = applyParticleCount;
window.updatePatternHud = updatePatternHud;
window.ironInterface = {
    get particles() { return particles; },
    get renderer() { return renderer; },
    get scene() { return scene; },
    get camera() { return camera; },
    get currentPattern() { return currentPattern; },
    get isTransitioning() { return isTransitioning; },
    get hasActiveHand() { return isLeftHandPresent || isRightHandPresent; },
    get cameraDistance() { return targetCameraZ; },
    params,
    applyParticleCount,
    setWaveIntensity,
    setParticleSize,
    setCameraDistance,
    transitionToPattern,
    forcePatternChange
};

// --- ANIMATION LOOP ---
function animate() {
    requestAnimationFrame(animate);
    if (!renderer || !camera || !scene) return;

    const deltaTime = Math.min(clock.getDelta(), 0.05);
    time += deltaTime; // Keep time updating for other potential uses

    // --- Particle Update ---
    if (particles && particles.geometry && particles.geometry.attributes.position) {
        const positions = particles.geometry.attributes.position.array;
        const count = params.particleCount;

        // Apply wave motion (if not transitioning)
        if (!isTransitioning) {
            const basePositions = particles.geometry.userData.basePositions;
            if (basePositions && basePositions.length === positions.length) {
                const hasWave = params.waveIntensity > 0.001;
                if (hasWave) {
                    const pulse = params.waveIntensity * 7.5;
                    for (let i = 0; i < count; i++) {
                        const idx = i * 3;
                        const driftA = time * 0.9 + i * 0.013;
                        const driftB = time * 0.65 + i * 0.021;
                        positions[idx] = basePositions[idx] + Math.cos(driftA) * pulse;
                        positions[idx + 1] = basePositions[idx + 1] + Math.sin(driftB) * pulse;
                        positions[idx + 2] = basePositions[idx + 2] + Math.sin(driftA + driftB) * pulse * 0.35;
                    }
                    particles.geometry.userData.waveApplied = true;
                    particles.geometry.attributes.position.needsUpdate = true;
                } else if (particles.geometry.userData.waveApplied) {
                    positions.set(basePositions);
                    particles.geometry.userData.waveApplied = false;
                    particles.geometry.attributes.position.needsUpdate = true;
                }
            }
        }

        // --- Transition Logic ---
        if (isTransitioning && particles.userData.fromPositions && particles.userData.toPositions && particles.userData.fromColors && particles.userData.toColors) {
            transitionProgress += params.transitionSpeed * deltaTime * 60; // Scale speed by frame time (approx)

            if (transitionProgress >= 1.0) {
                transitionProgress = 1.0;
                completeCurrentTransition(); // Finalize positions and clean up
            } else {
                const colors = particles.geometry.attributes.color.array; // Get color buffer
                const fromPos = particles.userData.fromPositions;
                const toPos = particles.userData.toPositions;
                const fromCol = particles.userData.fromColors;
                const toCol = particles.userData.toColors;
                const t = transitionProgress;
                const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

                // Check array lengths before interpolation
                if (positions && colors && fromPos && toPos && fromCol && toCol &&
                    fromPos.length === positions.length && toPos.length === positions.length &&
                    fromCol.length === colors.length && toCol.length === colors.length) {

                    for (let i = 0; i < count; i++) {
                        const index = i * 3;
                        // Interpolate positions
                        positions[index] = fromPos[index] * (1 - ease) + toPos[index] * ease;
                        positions[index + 1] = fromPos[index + 1] * (1 - ease) + toPos[index + 1] * ease;
                        positions[index + 2] = fromPos[index + 2] * (1 - ease) + toPos[index + 2] * ease;
                        // Interpolate colors
                        colors[index] = fromCol[index] * (1 - ease) + toCol[index] * ease;
                        colors[index + 1] = fromCol[index + 1] * (1 - ease) + toCol[index + 1] * ease;
                        colors[index + 2] = fromCol[index + 2] * (1 - ease) + toCol[index + 2] * ease;
                    }

                    particles.geometry.attributes.position.needsUpdate = true;
                    particles.geometry.attributes.color.needsUpdate = true;
                } else {
                    console.error("Transition data length mismatch or invalid data during interpolation!");
                    completeCurrentTransition(); // Attempt to recover by completing
                }
            }
        }
    }

    if (camera) {
        // --- Smooth Zoom Distance (Driven by Left Hand Pinch) ---
        const zoomSpeed = 0.04;
        const currentDistance = camera.position.length() > 0.1 ? camera.position.length() : targetCameraZ;
        let smoothedDistance = currentDistance + (targetCameraZ - currentDistance) * zoomSpeed;
        smoothedDistance = Math.max(MIN_CAMERA_Z, Math.min(MAX_CAMERA_Z, smoothedDistance));
    
        // --- Smooth Rotation Angle (X and Y axes) ---
        // X-axis (horizontal rotation)
        let deltaAngleX = targetCameraAngleX - currentCameraAngleX;
        while (deltaAngleX > Math.PI) deltaAngleX -= Math.PI * 2;
        while (deltaAngleX < -Math.PI) deltaAngleX += Math.PI * 2;
        currentCameraAngleX += deltaAngleX * rotationSmoothing;
        currentCameraAngleX = (currentCameraAngleX + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
        
        // Y-axis (vertical rotation)
        let deltaAngleY = targetCameraAngleY - currentCameraAngleY;
        currentCameraAngleY += deltaAngleY * rotationSmoothing;
        
        // Clamp Y rotation to prevent flipping
        currentCameraAngleY = Math.max(-maxYAngle, Math.min(maxYAngle, currentCameraAngleY));
    
        // --- Set Camera Position using Spherical Coordinates ---
        // Convert spherical coordinates (distance, xAngle, yAngle) to cartesian (x, y, z)
        camera.position.set(
            Math.sin(currentCameraAngleX) * Math.cos(currentCameraAngleY) * smoothedDistance,
            Math.sin(currentCameraAngleY) * smoothedDistance,
            Math.cos(currentCameraAngleX) * Math.cos(currentCameraAngleY) * smoothedDistance
        );
    
        camera.lookAt(0, 0, 0); // Always look at the center of the scene
    }

    if (composer) {
        composer.render();
    } else if (renderer && scene && camera) {
        renderer.render(scene, camera);
    }
}

// --- DAT.GUI ---
function initGUI() {
// Check if dat exists
if (typeof dat === 'undefined') {
console.warn("dat.GUI library not found. GUI controls will be unavailable.");
return; // Exit if dat.GUI is not loaded
}

try {
// Create GUI
gui = new dat.GUI({ width: 300 });
gui.close(); // Start with closed panel

// --- Animation Parameters ---
const animFolder = gui.addFolder('Animation');
animFolder.add(params, 'waveIntensity', 0, 1, 0.05).name('Wave Intensity');
animFolder.add(params, 'transitionSpeed', 0.001, 0.05, 0.001).name('Transition Speed');
animFolder.open();

// --- Visual Parameters ---
const visualFolder = gui.addFolder('Visual');
visualFolder.add(params, 'particleCount', PARTICLE_COUNT_MIN, PARTICLE_COUNT_MAX, PARTICLE_COUNT_STEP)
    .onFinishChange(applyParticleCount)
    .name('Particles');
visualFolder.add(params, 'particleSize', 0.1, 10, 0.1).onChange(function(value) {
    if (particles && particles.material) {
        particles.material.size = value;
    }
}).name('Particle Size');
visualFolder.open();

// --- Pattern Controls ---
gui.add(params, 'changePattern').name('Next Pattern');

// Add GUI styling (optional)
const guiElement = document.querySelector('.dg.ac');
if (guiElement) {
    guiElement.style.zIndex = "1000"; // Ensure GUI is above other elements
}

} catch (error) {
console.error("Error initializing dat.GUI:", error);
if(gui) gui.destroy(); // Clean up partial GUI if error occurred
gui = null;
}
}

// --- Updated onResults with Pinch and Rotation ---
function onResults(results) {
    if (!canvasCtx || !canvasElement || !videoElement || typeof drawConnectors === 'undefined' || typeof drawLandmarks === 'undefined') {
        return;
    }

    // --- Reset Hand States ---
    let wasLeftHandPresent = isLeftHandPresent; // Keep track if hand disappears
    let wasRightHandPresent = isRightHandPresent;
    isLeftHandPresent = false;
    isRightHandPresent = false;
    leftHandLandmarks = null;
    rightHandLandmarks = null;
    handDetected = results.multiHandLandmarks && results.multiHandLandmarks.length > 0;

    // --- Drawing Setup ---
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);

    // --- Process Detected Hands ---
    if (handDetected) {
        for (let i = 0; i < results.multiHandLandmarks.length; i++) {
            // Ensure handedness data exists for the current hand index
            if (!results.multiHandedness || !results.multiHandedness[i]) continue;

            const classification = results.multiHandedness[i];
            const landmarks = results.multiHandLandmarks[i];
            const isLeft = classification.label === 'Left';

            // --- Assign Landmarks based on Handedness ---
            if (isLeft) {
                isLeftHandPresent = true;
                leftHandLandmarks = landmarks;

                // --- Left Hand: Pinch for Zoom ---
                if (landmarks && landmarks.length > 8) { // Ensure landmarks are available
                    const thumbTip = landmarks[4];
                    const indexTip = landmarks[8];
                    const pinchDist = calculateDistance(thumbTip, indexTip);

                    // Map pinch distance to camera Z (zoom)
                    // Closer pinch = smaller Z (zoom in), wider pinch = larger Z (zoom out)
                    targetCameraZ = mapRange(pinchDist, MIN_PINCH_DIST, MAX_PINCH_DIST, MIN_CAMERA_Z, MAX_CAMERA_Z);
                    // Clamp value just in case mapRange doesn't clamp perfectly
                    targetCameraZ = Math.max(MIN_CAMERA_Z, Math.min(MAX_CAMERA_Z, targetCameraZ));
                    
                    // --- Draw a white line connecting thumb and index finger ---
                    canvasCtx.beginPath();
                    canvasCtx.moveTo(thumbTip.x * canvasElement.width, thumbTip.y * canvasElement.height);
                    canvasCtx.lineTo(indexTip.x * canvasElement.width, indexTip.y * canvasElement.height);
                    canvasCtx.strokeStyle = 'red';
                    canvasCtx.lineWidth = 5;
                    canvasCtx.stroke();
                }

            } else { // Right Hand
                isRightHandPresent = true;
                rightHandLandmarks = landmarks;

                // --- Right Hand: Rotation for Orbit ---
                if (landmarks && landmarks.length > 9) { // Ensure landmarks are available
                    const wrist = landmarks[0];
                    const middleMcp = landmarks[9];
                
                    // Calculate angle of the hand (vector from wrist to middle finger base)
                    const handAngleRad = Math.atan2(middleMcp.y - wrist.y, middleMcp.x - wrist.x) - (Math.PI / 2);
                    
                    // Use the wrist Y position for vertical tilt
                    const handYPosition = wrist.y;
                
                    // If this is the first frame the right hand is detected, store the initial values
                    if (!wasRightHandPresent || initialHandAngle === null) {
                        initialHandAngle = handAngleRad;
                        initialHandYPosition = handYPosition;
                        // Reset current camera angles to avoid jumps
                        currentCameraAngleX = targetCameraAngleX;
                        currentCameraAngleY = targetCameraAngleY;
                    }
                
                    // Calculate the change in horizontal angle
                    let angleDelta = handAngleRad - initialHandAngle;
                    
                    // Normalize delta angle to handle wrap-around
                    while (angleDelta > Math.PI) angleDelta -= Math.PI * 2;
                    while (angleDelta < -Math.PI) angleDelta += Math.PI * 2;
                    
                    // Calculate the change in vertical position
                    // We invert this because screen Y coordinates increase downward
                    const yDelta = initialHandYPosition - handYPosition;
                    
                    // Update target camera angles based on hand movements
                    targetCameraAngleX = currentCameraAngleX - (angleDelta * rotationSensitivity);
                    targetCameraAngleY = currentCameraAngleY + (yDelta * yRotationSensitivity);
                    
                    // Clamp Y angle to prevent flipping
                    targetCameraAngleY = Math.max(-maxYAngle, Math.min(maxYAngle, targetCameraAngleY));
                    
                    // Draw a visual indicator of vertical rotation
                    if (canvasCtx) {
                        const yIndicatorX = middleMcp.x * canvasElement.width;
                        const yIndicatorY = middleMcp.y * canvasElement.height;
                        const yIndicatorLength = 30 * Math.sin(targetCameraAngleY);
                        
                        canvasCtx.beginPath();
                        canvasCtx.moveTo(yIndicatorX, yIndicatorY);
                        canvasCtx.lineTo(yIndicatorX, yIndicatorY + yIndicatorLength);
                        canvasCtx.strokeStyle = '#FFFF00'; // Yellow
                        canvasCtx.lineWidth = 4;
                        canvasCtx.stroke();
                    }
                }
                
                // --- Reset initial values if right hand disappears ---
                if (!isRightHandPresent) {
                    initialHandAngle = null;
                    initialHandYPosition = null;
                }
            }

            // --- Draw Landmarks (Color-coded: Green=Left, Blue=Right) ---
            const color = isLeft ? '#00FF00' : '#0088FF'; // Green lines Left, Blue lines Right
            const dotColor = isLeft ? '#FF0044' : '#FFFF00'; // Red dots Left, Yellow dots Right
            if (landmarks) {
                drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, { color: color, lineWidth: 2 });
                drawLandmarks(canvasCtx, landmarks, { color: dotColor, lineWidth: 1, radius: 3 });
                
                // --- Draw hand function label ---
                const wrist = landmarks[0]; // Use wrist as reference point
                const labelText = isLeft ? "Zoom" : "Rotate";
                
                // Position label near but slightly offset from the wrist
                const labelX = wrist.x * canvasElement.width - (isLeft ? -30 : 30);
                const labelY = wrist.y * canvasElement.height - 25;
                
                // Draw text with shadow for better visibility
                canvasCtx.save(); // Save the current state
                
                // Apply counter-transformation to make text readable (flip horizontally)
                canvasCtx.scale(-1, 1);
                const flippedX = -labelX; // Negate x position for proper placement after flip
                
                // Add semi-transparent black rectangle background
                canvasCtx.font = "32px 'Courier New', monospace"; // Set font first to measure text
                const textMetrics = canvasCtx.measureText(labelText);
                const textWidth = textMetrics.width;
                const textHeight = 32; // Approximate height based on font size
                const padding = 8; // Padding around text

                // Draw the background rectangle
                canvasCtx.fillStyle = "rgba(0, 8, 255, 0.6)"; // Semi-transparent black
                canvasCtx.fillRect(
                    flippedX - padding, 
                    labelY - textHeight + padding/2, 
                    textWidth + padding*2, 
                    textHeight + padding
                );

                // Now draw the text on top of the rectangle
                canvasCtx.font = "32px 'Courier New', monospace";
                canvasCtx.fillStyle = "white"; // White text
                canvasCtx.fillText(labelText, flippedX, labelY);

                canvasCtx.restore(); // Restore the previous state
            }
        }

        // --- Reset initial angle if right hand disappears ---
        if (!isRightHandPresent) {
            initialHandAngle = null;
        }

        // --- Two-Hand Clap Detection Logic ---
        if (isLeftHandPresent && isRightHandPresent && leftHandLandmarks && rightHandLandmarks) {
            // Calculate distance between the two index fingertips
            const leftIndex = leftHandLandmarks[8]; // Index fingertip
            const rightIndex = rightHandLandmarks[8]; // Index fingertip

            // Calculate the Euclidean distance between hands
            const dx = leftIndex.x - rightIndex.x;
            const dy = leftIndex.y - rightIndex.y;
            const handDistance = Math.sqrt(dx * dx + dy * dy);

            const now = Date.now();

            // Check for the clap gesture pattern:
            // 1. Hands coming closer together
            // 2. Reaching minimum distance
            // 3. Then moving apart again

            // Step 1: Detect hands coming closer
            if (handDistance < lastHandDistance - 0.01) { // Added threshold to avoid noise
                handsComeCloser = true;
            }

            // Step 2: Detect when hands are close enough *after* coming closer
            if (handsComeCloser && handDistance < MIN_HANDS_DISTANCE) {
                handsMovingApart = true; // Mark that they *were* close
            }

            // Step 3: Detect hands moving apart significantly *after* being close
            if (handsComeCloser && handsMovingApart && handDistance > lastHandDistance + 0.02) { // Increased threshold
                if (now > lastClapTime + CLAP_COOLDOWN) {
                    console.log("Clap gesture detected!");
                    forcePatternChange();
                    lastClapTime = now;

                    // Reset clap detection state immediately after detection
                    handsComeCloser = false;
                    handsMovingApart = false;
                    lastHandDistance = handDistance; // Update distance to prevent immediate re-trigger
                }
            } else if (handDistance >= MIN_HANDS_DISTANCE && handsComeCloser && !handsMovingApart) {
                // If hands start moving apart before reaching the MIN distance, reset
                    handsComeCloser = false;
            } else if (handDistance >= MIN_HANDS_DISTANCE) {
                    // Reset if hands are far apart and weren't in the 'close' phase
                handsComeCloser = false;
                handsMovingApart = false;
            }

            // Update for next frame
            lastHandDistance = handDistance;

        } else {
            // Reset tracking if we don't have both hands
            lastHandDistance = Infinity;
            handsComeCloser = false;
            handsMovingApart = false;
        }
    } else {
        // No hands detected, reset states
        initialHandAngle = null; // Reset rotation anchor
        lastHandDistance = Infinity;
        handsComeCloser = false;
        handsMovingApart = false;
    }

    if (isLeftHandPresent && isRightHandPresent) {
        setGestureStatus('hands: zoom + orbit');
    } else if (isLeftHandPresent) {
        setGestureStatus('hand: zoom');
    } else if (isRightHandPresent) {
        setGestureStatus('hand: orbit');
    } else {
        setGestureStatus('hand link: scanning');
    }

    canvasCtx.restore();
}

function setupHandTracking() {
    if (!videoElement || !canvasElement || !canvasCtx) {
        console.error("Video or Canvas element not ready for Hand Tracking setup.");
        return;
    }

    // Check if MediaPipe components are loaded
    if (typeof Hands === 'undefined' || typeof Camera === 'undefined' ||
        typeof drawConnectors === 'undefined' || typeof drawLandmarks === 'undefined') {
        console.error("MediaPipe Hands/Camera/Drawing library not found.");
        const instructions = document.getElementById('instructions');
        if(instructions) instructions.textContent = "Hand tracking library failed to load.";
        setGestureStatus('hand link: offline');
        return;
    }

    // Reset clap detection variables
    lastHandDistance = Infinity;
    handsComeCloser = false;
    handsMovingApart = false;

    try {
        hands = new Hands({locateFile: (file) => {
        return `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`;
        }});

        hands.setOptions({
        // --- Track up to two hands ---
        maxNumHands: 2,
        // ---
        modelComplexity: 1,
        minDetectionConfidence: 0.6, // Adjusted confidence
        minTrackingConfidence: 0.6
        });

        hands.onResults(onResults);

        const camera = new Camera(videoElement, {
        onFrame: async () => {
            if (videoElement.readyState >= 2) { // HAVE_CURRENT_DATA or more
            await hands.send({image: videoElement});
            }
        },
        width: 640, // Internal processing resolution
        height: 360
        });

        camera.start()
        .then(() => console.log("Camera started successfully."))
        .catch(err => {
            console.error("Error starting webcam:", err);
            const instructions = document.getElementById('instructions');
            if(instructions) instructions.textContent = "Could not access webcam. Please grant permission and reload.";
            setGestureStatus('hand link: blocked');
        });

        console.log("Hand tracking setup complete.");

    } catch (error) {
        console.error("Error setting up MediaPipe Hands:", error);
        const instructions = document.getElementById('instructions');
        if(instructions) instructions.textContent = "Error initializing hand tracking.";
        setGestureStatus('hand link: error');
    }
}

function setupBloom() {
    const dependenciesReady = typeof THREE.EffectComposer === 'function' &&
        typeof THREE.RenderPass === 'function' &&
        typeof THREE.UnrealBloomPass === 'function' &&
        typeof THREE.ShaderPass === 'function' &&
        typeof ChromaticAberrationShader !== 'undefined';

    if (!dependenciesReady) {
        console.warn('Post-processing libraries are unavailable. Rendering without bloom.');
        composer = null;
        return;
    }

    try {
        composer = new THREE.EffectComposer(renderer);
        composer.addPass(new THREE.RenderPass(scene, camera));

        bloomPass = new THREE.UnrealBloomPass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            1.45,
            0.14,
            0.12
        );
        composer.addPass(bloomPass);

        chromaticAberrationPass = new THREE.ShaderPass(ChromaticAberrationShader);
        chromaticAberrationPass.uniforms.resolution.value.set(window.innerWidth, window.innerHeight);
        chromaticAberrationPass.uniforms.strength.value = 0.012;
        composer.addPass(chromaticAberrationPass);

        if (gui) {
            const bloomFolder = gui.addFolder('Bloom Effect');
            bloomFolder.add(bloomPass, 'strength', 0, 3, 0.05).name('Intensity');
            bloomFolder.add(bloomPass, 'radius', 0, 1, 0.05).name('Radius');
            bloomFolder.add(bloomPass, 'threshold', 0, 1, 0.05).name('Threshold');

            const chromaticFolder = gui.addFolder('Chromatic Aberration');
            chromaticFolder.add(chromaticAberrationPass.uniforms.strength, 'value', 0, 0.05, 0.001).name('Strength');
        }

        composer.setSize(window.innerWidth, window.innerHeight);
    } catch (error) {
        console.warn('Post-processing initialization failed. Rendering without effects.', error);
        composer = null;
        bloomPass = null;
        chromaticAberrationPass = null;
    }
}
    
function calculateDistance(landmark1, landmark2) {
    if (!landmark1 || !landmark2) return Infinity;
    const dx = landmark1.x - landmark2.x;
    const dy = landmark1.y - landmark2.y;
    return Math.sqrt(dx * dx + dy * dy);
}
