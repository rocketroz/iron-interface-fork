// Web Speech API integration for pattern and particle controls.
(function () {
    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    const speechOutput = document.getElementById('speech-output');

    function setTranscript(text) {
        if (speechOutput) {
            speechOutput.textContent = text;
        }
    }

    function updateVoiceHud(text) {
        if (typeof setVoiceStatus === 'function') {
            setVoiceStatus(text);
        }
    }

    function transitionToNamedPattern(name) {
        const index = patternNames.findIndex(p => p.toLowerCase() === name.toLowerCase());
        if (index === -1) return false;

        if (isTransitioning) {
            completeCurrentTransition();
        }

        if (index !== currentPattern) {
            transitionToPattern(index);
        } else if (typeof updatePatternHud === 'function') {
            updatePatternHud(index);
        }

        return true;
    }

    function applyVoiceCommand(transcript) {
        const normalized = transcript.trim().toLowerCase();
        if (!normalized) return;

        setTranscript(normalized);
        console.log("Heard:", normalized);

        for (const name of patternNames) {
            if (normalized.includes(name.toLowerCase())) {
                transitionToNamedPattern(name);
                return;
            }
        }

        if (/\b(next|change|switch|new pattern|another)\b/.test(normalized)) {
            forcePatternChange();
            return;
        }

        if (/\b(20\s?k|twenty thousand|full field|more particles|boost)\b/.test(normalized)) {
            applyParticleCount(20000);
            return;
        }

        if (/\b(50\s?k|fifty thousand|maximum|max particles)\b/.test(normalized)) {
            applyParticleCount(50000);
            return;
        }

        if (/\b(30\s?k|thirty thousand)\b/.test(normalized)) {
            applyParticleCount(30000);
            return;
        }

        if (/\b(less particles|lighter|fewer particles)\b/.test(normalized)) {
            applyParticleCount(10000);
            return;
        }

        if (/\b(calm|still|quiet|freeze)\b/.test(normalized)) {
            params.waveIntensity = 0;
            return;
        }

        if (/\b(alive|pulse|move|wave)\b/.test(normalized)) {
            params.waveIntensity = 0.18;
        }
    }

    if (!SpeechRecognitionCtor) {
        updateVoiceHud('voice: unsupported');
        setTranscript('voice unavailable');
        return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    let shouldListen = !document.hidden;
    let isListening = false;

    function startRecognition() {
        if (!shouldListen || isListening) return;

        try {
            recognition.start();
        } catch (error) {
            updateVoiceHud('voice: waiting');
        }
    }

    recognition.onstart = function () {
        isListening = true;
        updateVoiceHud('voice: listening');
    };

    recognition.onresult = function (event) {
        for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) {
                applyVoiceCommand(event.results[i][0].transcript);
            }
        }
    };

    recognition.onerror = function (event) {
        if (event.error === 'aborted') return;
        console.warn('Speech recognition error:', event.error);
        updateVoiceHud(`voice: ${event.error}`);

        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            shouldListen = false;
        }
    };

    recognition.onend = function () {
        isListening = false;

        if (shouldListen) {
            updateVoiceHud('voice: restarting');
            window.setTimeout(startRecognition, 400);
        }
    };

    window.addEventListener('load', () => {
        if (typeof updatePatternHud === 'function') {
            updatePatternHud(currentPattern);
        }
        startRecognition();
    });

    document.addEventListener('visibilitychange', () => {
        shouldListen = !document.hidden;
        if (!shouldListen && isListening) {
            recognition.stop();
        } else if (shouldListen) {
            startRecognition();
        }
    });
})();
