document.addEventListener('DOMContentLoaded', () => {
    // Riferimenti DOM
    const photo = document.getElementById('background-photo');
    const patternDisplay = document.getElementById('pattern-display');
    const feedbackMessage = document.getElementById('feedback-message');
    const startGameButton = document.getElementById('start-game-button');
    const colorButtons = document.querySelectorAll('.color-button');
    
    // --- WEB AUDIO API SETUP (La soluzione per Android) ---
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const audioCtx = new AudioContext();
    
    const soundAssets = {
        beep: { url: 'beep.mp3', buffer: null },
        ding: { url: 'ding.mp3', buffer: null },
        crash: { url: 'crash.mp3', buffer: null },
        bell: { url: 'bell.mp3', buffer: null }
    };

    // Carica tutti i suoni in memoria all'avvio
    async function loadAllSounds() {
        for (const [key, asset] of Object.entries(soundAssets)) {
            try {
                const response = await fetch(asset.url);
                const arrayBuffer = await response.arrayBuffer();
                const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
                asset.buffer = audioBuffer;
            } catch (e) {
                console.error(`Errore caricamento ${key}:`, e);
            }
        }
    }
    
    // Avvia il caricamento subito
    loadAllSounds();

    // Funzione per riprodurre il suono dal buffer di memoria
    function playSound(name) {
        // Se il contesto è sospeso (comune su Android), riavvialo
        if (audioCtx.state === 'suspended') {
            audioCtx.resume();
        }
        
        const asset = soundAssets[name];
        if (asset && asset.buffer) {
            const source = audioCtx.createBufferSource();
            source.buffer = asset.buffer;
            source.connect(audioCtx.destination);
            source.start(0);
        }
    }

    // Sblocco audio su interazione utente (Cruciale per Android)
    function unlockAudioContext() {
        if (audioCtx.state === 'suspended') {
            audioCtx.resume().then(() => {
                // Riproduci un silenzio impercettibile per "scaldare" il motore audio
                const buffer = audioCtx.createBuffer(1, 1, 22050);
                const source = audioCtx.createBufferSource();
                source.buffer = buffer;
                source.connect(audioCtx.destination);
                source.start(0);
            });
        }
    }

    // --- FINE SETUP AUDIO ---

    // Variabili di stato gioco
    let countdownInterval = null; 
    const colorToBtnId = { 'Rosso': 'btn-red', 'Verde': 'btn-green', 'Blu': 'btn-blue' };
    const COLORS = ['Rosso', 'Verde', 'Blu'];
    
    // CONFIGURAZIONE GIOCO
    const MIN_WINS = 3;                 
    const WIN_KEY = "1520";             
    const FAIL_KEY = "2202";            
    const MAX_ROUNDS = 5;           
    const FIXED_TIME_MS = 3000; 
    const PATTERN_LENGTHS = [3, 3, 4, 5, 6]; 

    let requiredPattern = [];
    let userAttempt = [];
    let gameActive = false;
    let roundsLeft = MAX_ROUNDS; 
    let successCount = 0;               

    function triggerHapticFeedback() {
        if (navigator.vibrate) navigator.vibrate(50); 
    }
    
    function startCountdownBeeps(limitMs) {
        stopCountdownBeeps(); 
        const totalBeeps = 5; 
        const intervalDuration = limitMs / (totalBeeps - 1);
        let beepsLeft = totalBeeps;
        
        playSound('beep');
        beepsLeft--;

        countdownInterval = setInterval(() => {
            if (beepsLeft > 0 && gameActive) {
                playSound('beep');
                beepsLeft--;
            } else {
                clearInterval(countdownInterval);
            }
        }, intervalDuration); 
    }
    
    function stopCountdownBeeps() {
        if (countdownInterval) {
            clearInterval(countdownInterval);
            countdownInterval = null;
        }
    }

    function flashInputButton(btn) {
        btn.classList.add('flash');
        triggerHapticFeedback(); 
        setTimeout(() => btn.classList.remove('flash'), 100); 
    }
    
    // --- LOGICA GIOCO ---

    function generatePattern(length) {
        let p = [];
        for (let i = 0; i < length; i++) {
            p.push(COLORS[Math.floor(Math.random() * 3)]);
        }
        return p; 
    }

    function flashPattern(patternArray) {
        let delay = 0;
        colorButtons.forEach(btn => btn.disabled = true); 
        
        patternArray.forEach((color) => {
            const btn = document.getElementById(colorToBtnId[color]);
            setTimeout(() => {
                btn.classList.add('flash');
                playSound('ding');
            }, delay);
            delay += 600; 
            setTimeout(() => btn.classList.remove('flash'), delay);
            delay += 200; 
        });
        return delay;
    }

    function startGame() {
        unlockAudioContext(); // Assicurati che l'audio sia attivo

        if (roundsLeft <= 0) { checkEndState(); return; }

        const currentRoundIdx = MAX_ROUNDS - roundsLeft; 
        const currentPatternLength = PATTERN_LENGTHS[currentRoundIdx];
        const limitMs = FIXED_TIME_MS; 
        
        startGameButton.style.display = 'none'; 
        userAttempt = [];
        
        feedbackMessage.textContent = `Round ${currentRoundIdx + 1} di ${MAX_ROUNDS}. Sequenza: ${currentPatternLength} colori.`;
        patternDisplay.textContent = 'Osserva...';
        
        setTimeout(() => {
            requiredPattern = generatePattern(currentPatternLength);
            const duration = flashPattern(requiredPattern);
            
            setTimeout(() => {
                gameActive = true;
                if(photo) {
                    photo.style.transitionDuration = `${limitMs/1000}s`; 
                    photo.style.opacity = '0'; 
                }
                
                colorButtons.forEach(btn => btn.disabled = false); 
                patternDisplay.textContent = 'RIPETI!';
                
                startCountdownBeeps(limitMs); 
                const failTimer = setTimeout(() => handleLoss(true), limitMs); 

                colorButtons.forEach(btn => {
                    // Reset listener per evitare duplicati
                    btn.onclick = (e) => {
                        if(!gameActive) return;
                        flashInputButton(btn);
                        
                        const color = btn.dataset.color;
                        if (color === requiredPattern[userAttempt.length]) {
                            userAttempt.push(color);
                            // Sequenza completata
                            if (userAttempt.length === requiredPattern.length) {
                                clearTimeout(failTimer); 
                                handleWin();
                            }
                        } else {
                            clearTimeout(failTimer);
                            playSound('crash');
                            handleLoss(false); 
                        }
                    };
                });

            }, duration); 
        }, 1000); 
    }

    function handleWin() {
        gameActive = false;
        roundsLeft--; 
        successCount++;
        stopCountdownBeeps(); 
        playSound('bell');
        endRound();
    }

    function handleLoss(isTimeout) {
        gameActive = false;
        roundsLeft--; 
        stopCountdownBeeps(); 
        if(isTimeout) playSound('crash');
        endRound();
    }
    
    function endRound() {
        colorButtons.forEach(btn => btn.onclick = null);
        patternDisplay.textContent = 'Stop';
        feedbackMessage.textContent = `Round completati: ${MAX_ROUNDS - roundsLeft}/${MAX_ROUNDS}`;
        
        if (roundsLeft <= 0) {
            setTimeout(checkEndState, 2000); 
        } else {
            setTimeout(() => {
                if(photo) {
                    photo.style.transitionDuration = '0.5s'; 
                    photo.style.opacity = '1'; 
                }
                startGameButton.style.display = 'block'; 
                patternDisplay.textContent = 'Premi per continuare';
            }, 2000); 
        }
    }
    
    function checkEndState() {
        if(photo) photo.style.opacity = '1'; 
        startGameButton.style.display = 'none'; 
        
        feedbackMessage.textContent = "PASSWORD";
        feedbackMessage.style.fontSize = "3vh"; 
        
        patternDisplay.textContent = (successCount >= MIN_WINS) ? WIN_KEY : FAIL_KEY;
    }

    // --- EVENT LISTENERS ---

    if(startGameButton) {
        // Sblocca l'audio appena si tocca il pulsante Start
        startGameButton.addEventListener('touchstart', unlockAudioContext, { passive: false });
        startGameButton.addEventListener('click', startGame);
    }

    // Supporto touch reattivo per i colori
    colorButtons.forEach(btn => {
        btn.addEventListener('touchstart', (e) => {
            e.preventDefault(); 
            btn.click();
        }, { passive: false });
    });
});