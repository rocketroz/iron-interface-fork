// Local music-file analysis for audio-reactive pattern and control changes.
(function () {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    const fileInput = document.getElementById('music-file-input');
    const playToggle = document.getElementById('music-play-toggle');
    const trackName = document.getElementById('music-track-name');
    const patternToggle = document.getElementById('music-pattern-toggle');
    const controlToggle = document.getElementById('music-control-toggle');
    const bassMeter = document.getElementById('bass-meter');
    const midMeter = document.getElementById('mid-meter');
    const highMeter = document.getElementById('high-meter');

    if (!fileInput || !playToggle || !AudioContextCtor) {
        if (typeof setAudioStatus === 'function') {
            setAudioStatus('audio: unsupported');
        }
        return;
    }

    const audio = new Audio();
    audio.preload = 'metadata';

    let audioContext = null;
    let sourceNode = null;
    let analyser = null;
    let frequencyData = null;
    let objectUrl = null;
    let animationFrame = null;
    let lastBeatTime = 0;
    let averageBass = 0.18;
    let smoothedBass = 0;
    let smoothedMid = 0;
    let smoothedHigh = 0;
    let controlSnapshot = null;

    function setPanelStatus(text) {
        if (typeof setAudioStatus === 'function') {
            setAudioStatus(text);
        }
    }

    function setMeter(element, value) {
        if (element) {
            element.style.transform = `scaleX(${Math.max(0, Math.min(1, value))})`;
        }
    }

    function captureControlSnapshot() {
        if (controlSnapshot || !window.ironInterface) return;
        controlSnapshot = {
            waveIntensity: window.ironInterface.params.waveIntensity,
            particleSize: window.ironInterface.params.particleSize,
            cameraDistance: window.ironInterface.cameraDistance
        };
    }

    function restoreControlSnapshot() {
        if (!controlSnapshot || !window.ironInterface) return;
        window.ironInterface.setWaveIntensity(controlSnapshot.waveIntensity);
        window.ironInterface.setParticleSize(controlSnapshot.particleSize);
        window.ironInterface.setCameraDistance(controlSnapshot.cameraDistance);
        controlSnapshot = null;
    }

    function ensureAudioGraph() {
        if (!audioContext) {
            audioContext = new AudioContextCtor();
        }

        if (!analyser) {
            analyser = audioContext.createAnalyser();
            analyser.fftSize = 1024;
            analyser.smoothingTimeConstant = 0.78;
            frequencyData = new Uint8Array(analyser.frequencyBinCount);
        }

        if (!sourceNode) {
            sourceNode = audioContext.createMediaElementSource(audio);
            sourceNode.connect(analyser);
            analyser.connect(audioContext.destination);
        }
    }

    function frequencyBandAverage(minHz, maxHz) {
        if (!analyser || !frequencyData || !audioContext) return 0;

        const nyquist = audioContext.sampleRate / 2;
        const firstBin = Math.max(0, Math.floor((minHz / nyquist) * frequencyData.length));
        const lastBin = Math.min(frequencyData.length - 1, Math.ceil((maxHz / nyquist) * frequencyData.length));
        let total = 0;
        let samples = 0;

        for (let i = firstBin; i <= lastBin; i++) {
            total += frequencyData[i] / 255;
            samples += 1;
        }

        return samples ? total / samples : 0;
    }

    function analyzeAudio() {
        if (!analyser || audio.paused || audio.ended) {
            animationFrame = null;
            return;
        }

        analyser.getByteFrequencyData(frequencyData);

        const bass = frequencyBandAverage(32, 180);
        const mid = frequencyBandAverage(180, 2200);
        const high = frequencyBandAverage(2200, 12000);

        smoothedBass += (bass - smoothedBass) * 0.24;
        smoothedMid += (mid - smoothedMid) * 0.18;
        smoothedHigh += (high - smoothedHigh) * 0.2;
        averageBass += (bass - averageBass) * 0.018;

        setMeter(bassMeter, smoothedBass * 1.8);
        setMeter(midMeter, smoothedMid * 1.8);
        setMeter(highMeter, smoothedHigh * 1.8);

        if (controlToggle && controlToggle.checked && window.ironInterface) {
            captureControlSnapshot();
            const waveIntensity = 0.04 + smoothedBass * 0.56 + smoothedMid * 0.16;
            const particleSize = 0.28 + smoothedHigh * 1.25 + smoothedBass * 0.42;
            const cameraDistance = 128 - smoothedBass * 70 + smoothedHigh * 16;

            window.ironInterface.setWaveIntensity(waveIntensity);
            window.ironInterface.setParticleSize(particleSize);
            if (!window.ironInterface.hasActiveHand) {
                window.ironInterface.setCameraDistance(cameraDistance);
            }
        }

        const now = performance.now();
        const threshold = Math.max(0.18, averageBass * 1.48);
        const beatReady = now - lastBeatTime > 820;
        const clearTransient = bass > threshold && bass - averageBass > 0.075;

        if (patternToggle && patternToggle.checked && beatReady && clearTransient && window.ironInterface) {
            window.ironInterface.forcePatternChange();
            lastBeatTime = now;
        }

        animationFrame = requestAnimationFrame(analyzeAudio);
    }

    function startAnalysis() {
        if (!animationFrame) {
            animationFrame = requestAnimationFrame(analyzeAudio);
        }
    }

    function stopAnalysis() {
        if (animationFrame) {
            cancelAnimationFrame(animationFrame);
            animationFrame = null;
        }
    }

    function resetMeters() {
        smoothedBass = 0;
        smoothedMid = 0;
        smoothedHigh = 0;
        setMeter(bassMeter, 0);
        setMeter(midMeter, 0);
        setMeter(highMeter, 0);
    }

    fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;

        if (objectUrl) {
            URL.revokeObjectURL(objectUrl);
        }

        audio.pause();
        stopAnalysis();
        restoreControlSnapshot();
        objectUrl = URL.createObjectURL(file);
        audio.src = objectUrl;
        audio.load();
        resetMeters();
        averageBass = 0.18;
        lastBeatTime = 0;

        trackName.textContent = file.name;
        playToggle.disabled = false;
        playToggle.textContent = 'Play';
        setPanelStatus('audio: loaded');
    });

    playToggle.addEventListener('click', async () => {
        if (!audio.src) return;

        ensureAudioGraph();

        try {
            if (audioContext.state !== 'running') {
                await audioContext.resume();
            }

            if (audio.paused) {
                if (controlToggle && controlToggle.checked) {
                    captureControlSnapshot();
                }
                await audio.play();
                playToggle.textContent = 'Pause';
                setPanelStatus('audio: listening');
                startAnalysis();
            } else {
                audio.pause();
                playToggle.textContent = 'Play';
                setPanelStatus('audio: paused');
                stopAnalysis();
                restoreControlSnapshot();
            }
        } catch (error) {
            console.warn('Could not start audio analysis:', error);
            restoreControlSnapshot();
            setPanelStatus('audio: blocked');
        }
    });

    audio.addEventListener('ended', () => {
        playToggle.textContent = 'Play';
        stopAnalysis();
        resetMeters();
        restoreControlSnapshot();
        setPanelStatus('audio: ended');
    });

    if (controlToggle) {
        controlToggle.addEventListener('change', () => {
            if (controlToggle.checked && !audio.paused) {
                captureControlSnapshot();
            } else if (!controlToggle.checked) {
                restoreControlSnapshot();
            }
        });
    }

    window.addEventListener('beforeunload', () => {
        stopAnalysis();
        restoreControlSnapshot();
        if (objectUrl) {
            URL.revokeObjectURL(objectUrl);
        }
        if (audioContext) {
            audioContext.close();
        }
    });
})();
