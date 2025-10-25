/**
 * Pixel Camera Simulator - Pokročilá webová kamera s zoomem až 100x
 * Napodobuje chování a UI kamery Google Pixel
 */

class PixelCamera {
    constructor() {
        // Základní proměnné
        this.video = document.getElementById('camera-video');
        this.zoomCanvas = document.getElementById('zoom-canvas');
        this.miniCanvas = document.getElementById('mini-canvas');
        this.miniPreview = document.getElementById('mini-preview');
        this.zoomDisplay = document.getElementById('current-zoom');
        this.zoomSlider = document.getElementById('zoom-slider');
        this.loadingOverlay = document.getElementById('loading-overlay');
        this.errorOverlay = document.getElementById('error-overlay');
        this.debugInfo = document.getElementById('debug-info');
        
        // Stav kamery
        this.currentStream = null;
        this.currentZoom = 1;
        this.maxZoom = 100;
        this.isInitialized = false;
        this.availableDevices = [];
        this.currentDeviceId = null;
        this.lensMultipliers = { ultra: 0.5, standard: 1, telephoto: 5 };
        this.currentLens = 'standard';
        
        // Touch gesture proměnné
        this.lastTouchDistance = 0;
        this.initialZoom = 1;
        this.isPinching = false;
        
        // Double tap pro reset zoom
        this.lastTapTime = 0;
        this.tapCount = 0;
        
        this.init();
    }
    
    /**
     * Inicializace kamery a UI
     */
    async init() {
        try {
            // Zobrazit loading
            this.showLoading();
            
            // Získat seznam dostupných zařízení
            await this.enumerateDevices();
            
            // Spustit kameru s výchozím nastavením
            await this.startCamera();
            
            // Nastavit event listenery
            this.setupEventListeners();
            
            // Skrýt loading a zobrazit UI
            this.hideLoading();
            this.showUI();
            
            this.isInitialized = true;
            
        } catch (error) {
            console.error('Chyba při inicializaci kamery:', error);
            this.showError('Nepodařilo se inicializovat kameru: ' + error.message);
        }
    }
    
    /**
     * Získání seznamu dostupných video zařízení
     */
    async enumerateDevices() {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            this.availableDevices = devices.filter(device => device.kind === 'videoinput');
            
            console.log('Dostupná video zařízení:', this.availableDevices);
            this.updateDebugInfo();
            
            // Nastavit dostupnost objektivů podle počtu zařízení
            this.setupLensButtons();
            
        } catch (error) {
            console.error('Chyba při získávání seznamu zařízení:', error);
        }
    }
    
    /**
     * Spuštění kamery s konkrétním zařízením
     */
    async startCamera(deviceId = null) {
        try {
            // Zastavit současný stream
            if (this.currentStream) {
                this.currentStream.getTracks().forEach(track => track.stop());
            }
            
            // Nastavit constraints pro kameru
            const constraints = {
                video: {
                    deviceId: deviceId ? { exact: deviceId } : undefined,
                    width: { ideal: 1920 },
                    height: { ideal: 1080 },
                    facingMode: deviceId ? undefined : 'environment'
                }
            };
            
            // Získat stream z kamery
            this.currentStream = await navigator.mediaDevices.getUserMedia(constraints);
            this.currentDeviceId = deviceId;
            
            // Nastavit video element
            this.video.srcObject = this.currentStream;
            
            // Počkat na načtení videa
            await new Promise((resolve) => {
                this.video.onloadedmetadata = resolve;
            });
            
            // Nastavit canvas rozměry
            this.setupCanvas();
            
            console.log('Kamera úspěšně spuštěna');
            
        } catch (error) {
            console.error('Chyba při spouštění kamery:', error);
            throw error;
        }
    }
    
    /**
     * Nastavení canvas elementů pro zoom
     */
    setupCanvas() {
        const rect = this.video.getBoundingClientRect();
        
        // Hlavní zoom canvas
        this.zoomCanvas.width = rect.width;
        this.zoomCanvas.height = rect.height;
        
        // Mini preview canvas
        this.miniCanvas.width = 100;
        this.miniCanvas.height = 100;
    }
    
    /**
     * Nastavení dostupnosti tlačítek objektivů
     */
    setupLensButtons() {
        const ultraBtn = document.getElementById('lens-ultra-wide');
        const standardBtn = document.getElementById('lens-standard');
        const telephotoBtn = document.getElementById('lens-telephoto');
        
        // Ultra-wide objektiv (obvykle první kamera)
        ultraBtn.disabled = this.availableDevices.length < 2;
        
        // Standard objektiv (vždy dostupný)
        standardBtn.disabled = false;
        
        // Telephoto objektiv (obvykle třetí kamera)
        telephotoBtn.disabled = this.availableDevices.length < 3;
        
        // Aktivovat standard objektiv jako výchozí
        this.setActiveLens('standard');
    }
    
    /**
     * Nastavení event listenerů
     */
    setupEventListeners() {
        // Zoom ovládání
        this.zoomSlider.addEventListener('input', (e) => {
            this.setZoom(parseFloat(e.target.value));
        });
        
        document.getElementById('zoom-in').addEventListener('click', () => {
            this.zoomIn();
        });
        
        document.getElementById('zoom-out').addEventListener('click', () => {
            this.zoomOut();
        });
        
        document.getElementById('reset-zoom').addEventListener('click', () => {
            this.resetZoom();
        });
        
        // Výběr objektivu
        document.querySelectorAll('.lens-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (!btn.disabled) {
                    this.switchLens(e.target.dataset.zoom);
                }
            });
        });
        
        // Touch gestures pro mobilní zařízení
        this.setupTouchGestures();
        
        // Double tap pro reset zoom
        this.video.addEventListener('dblclick', () => {
            this.resetZoom();
        });
        
        // Retry tlačítko
        document.getElementById('retry-camera').addEventListener('click', () => {
            this.hideError();
            this.init();
        });
        
        // Resize handler
        window.addEventListener('resize', () => {
            this.setupCanvas();
            this.updateZoom();
        });
    }
    
    /**
     * Nastavení touch gestures pro pinch-to-zoom
     */
    setupTouchGestures() {
        this.video.addEventListener('touchstart', (e) => {
            if (e.touches.length === 2) {
                this.isPinching = true;
                this.lastTouchDistance = this.getTouchDistance(e.touches);
                this.initialZoom = this.currentZoom;
            } else if (e.touches.length === 1) {
                // Single tap detection pro double tap
                const currentTime = Date.now();
                if (currentTime - this.lastTapTime < 300) {
                    this.tapCount++;
                    if (this.tapCount === 2) {
                        this.resetZoom();
                        this.tapCount = 0;
                    }
                } else {
                    this.tapCount = 1;
                }
                this.lastTapTime = currentTime;
            }
        });
        
        this.video.addEventListener('touchmove', (e) => {
            if (this.isPinching && e.touches.length === 2) {
                e.preventDefault();
                const currentDistance = this.getTouchDistance(e.touches);
                const scale = currentDistance / this.lastTouchDistance;
                const newZoom = Math.max(0.5, Math.min(this.maxZoom, this.initialZoom * scale));
                this.setZoom(newZoom);
            }
        });
        
        this.video.addEventListener('touchend', () => {
            this.isPinching = false;
        });
    }
    
    /**
     * Výpočet vzdálenosti mezi dvěma dotyky
     */
    getTouchDistance(touches) {
        const dx = touches[0].clientX - touches[1].clientX;
        const dy = touches[0].clientY - touches[1].clientY;
        return Math.sqrt(dx * dx + dy * dy);
    }
    
    /**
     * Přepnutí objektivu
     */
    async switchLens(zoomLevel) {
        try {
            const zoom = parseFloat(zoomLevel);
            this.currentLens = Object.keys(this.lensMultipliers).find(
                key => this.lensMultipliers[key] === zoom
            );
            
            // Najít odpovídající zařízení
            let targetDeviceId = null;
            
            if (zoom === 0.5 && this.availableDevices.length >= 2) {
                // Ultra-wide objektiv
                targetDeviceId = this.availableDevices[0].deviceId;
            } else if (zoom === 1) {
                // Standard objektiv
                targetDeviceId = this.availableDevices.length >= 2 ? 
                    this.availableDevices[1].deviceId : this.availableDevices[0].deviceId;
            } else if (zoom === 5 && this.availableDevices.length >= 3) {
                // Telephoto objektiv
                targetDeviceId = this.availableDevices[2].deviceId;
            }
            
            // Přepnout kameru
            if (targetDeviceId && targetDeviceId !== this.currentDeviceId) {
                await this.startCamera(targetDeviceId);
            }
            
            // Aktualizovat UI
            this.setActiveLens(this.currentLens);
            
            // Resetovat zoom na základní úroveň objektivu
            this.setZoom(zoom);
            
        } catch (error) {
            console.error('Chyba při přepínání objektivu:', error);
        }
    }
    
    /**
     * Nastavení aktivního objektivu v UI
     */
    setActiveLens(lens) {
        document.querySelectorAll('.lens-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        
        const activeBtn = document.querySelector(`[data-zoom="${this.lensMultipliers[lens]}"]`);
        if (activeBtn) {
            activeBtn.classList.add('active');
        }
    }
    
    /**
     * Nastavení zoomu
     */
    setZoom(zoom) {
        this.currentZoom = Math.max(0.5, Math.min(this.maxZoom, zoom));
        this.updateZoom();
        this.updateZoomDisplay();
        this.updateZoomSlider();
        this.updateMiniPreview();
    }
    
    /**
     * Aktualizace vizuálního zoomu
     */
    updateZoom() {
        const baseZoom = this.lensMultipliers[this.currentLens];
        const digitalZoom = this.currentZoom / baseZoom;
        
        // Aplikovat transform na video element
        this.video.style.transform = `scale(${digitalZoom})`;
        
        // Pokud je zoom > 10x, zobrazit mini preview
        if (this.currentZoom > 10) {
            this.miniPreview.classList.add('visible');
            this.updateMiniPreview();
        } else {
            this.miniPreview.classList.remove('visible');
        }
    }
    
    /**
     * Aktualizace mini preview boxu
     */
    updateMiniPreview() {
        if (this.currentZoom <= 10) return;
        
        const miniCtx = this.miniCanvas.getContext('2d');
        const videoRect = this.video.getBoundingClientRect();
        
        // Vykreslit mini preview
        miniCtx.drawImage(
            this.video,
            0, 0, this.video.videoWidth, this.video.videoHeight,
            0, 0, 100, 100
        );
        
        // Vykreslit indikátor aktuální oblasti
        const zoomFactor = this.currentZoom / this.lensMultipliers[this.currentLens];
        const indicatorSize = 100 / zoomFactor;
        const indicatorX = (100 - indicatorSize) / 2;
        const indicatorY = (100 - indicatorSize) / 2;
        
        miniCtx.strokeStyle = '#ffd700';
        miniCtx.lineWidth = 2;
        miniCtx.strokeRect(indicatorX, indicatorY, indicatorSize, indicatorSize);
    }
    
    /**
     * Aktualizace zobrazení zoomu
     */
    updateZoomDisplay() {
        this.zoomDisplay.textContent = `${this.currentZoom.toFixed(1)}×`;
    }
    
    /**
     * Aktualizace slideru
     */
    updateZoomSlider() {
        this.zoomSlider.value = this.currentZoom;
    }
    
    /**
     * Zoom in
     */
    zoomIn() {
        const step = this.currentZoom < 5 ? 0.1 : 1;
        this.setZoom(this.currentZoom + step);
    }
    
    /**
     * Zoom out
     */
    zoomOut() {
        const step = this.currentZoom < 5 ? 0.1 : 1;
        this.setZoom(this.currentZoom - step);
    }
    
    /**
     * Reset zoomu na základní úroveň objektivu
     */
    resetZoom() {
        const baseZoom = this.lensMultipliers[this.currentLens];
        this.setZoom(baseZoom);
    }
    
    /**
     * Zobrazení loading overlay
     */
    showLoading() {
        this.loadingOverlay.style.display = 'flex';
    }
    
    /**
     * Skrytí loading overlay
     */
    hideLoading() {
        this.loadingOverlay.style.display = 'none';
    }
    
    /**
     * Zobrazení UI
     */
    showUI() {
        document.querySelector('.camera-ui').classList.add('loaded');
    }
    
    /**
     * Zobrazení chyby
     */
    showError(message) {
        this.hideLoading();
        document.getElementById('error-message').textContent = message;
        this.errorOverlay.classList.remove('hidden');
    }
    
    /**
     * Skrytí chyby
     */
    hideError() {
        this.errorOverlay.classList.add('hidden');
    }
    
    /**
     * Aktualizace debug informací
     */
    updateDebugInfo() {
        const deviceList = document.getElementById('device-list');
        const constraintsInfo = document.getElementById('current-constraints');
        
        deviceList.innerHTML = '<strong>Dostupná zařízení:</strong><br>';
        this.availableDevices.forEach((device, index) => {
            deviceList.innerHTML += `${index + 1}. ${device.label || 'Neznámé zařízení'} (${device.deviceId})<br>`;
        });
        
        constraintsInfo.innerHTML = `
            <strong>Aktuální nastavení:</strong><br>
            Objektiv: ${this.currentLens} (${this.lensMultipliers[this.currentLens]}×)<br>
            Zoom: ${this.currentZoom.toFixed(1)}×<br>
            Zařízení: ${this.currentDeviceId || 'Výchozí'}
        `;
    }
}

// Inicializace aplikace po načtení DOM
document.addEventListener('DOMContentLoaded', () => {
    // Zkontrolovat podporu getUserMedia
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert('Váš prohlížeč nepodporuje přístup ke kameře. Použijte moderní prohlížeč s HTTPS.');
        return;
    }
    
    // Spustit Pixel Camera
    window.pixelCamera = new PixelCamera();
    
    // Debug režim (odkomentovat pro vývoj)
    // document.getElementById('debug-info').classList.remove('hidden');
});

// Export pro případné použití v modulárním systému
if (typeof module !== 'undefined' && module.exports) {
    module.exports = PixelCamera;
}
