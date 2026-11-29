// ==========================================
// 1. INISIALISASI PETA & BASEMAP
// ==========================================
const map = L.map('map').setView([-7.2756, 112.7759], 11);

// Peta Dasar Utama (OpenStreetMap)
const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

// Peta Dasar Alternatif (Satelit Esri)
const satelitLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri'
});

// ==========================================
// 2. WADAH LAYER DINAMIS & VARIABEL GLOBAL
// ==========================================
const batasAdminLayer = L.layerGroup().addTo(map);     // Batas Kecamatan
const batasKelurahanLayer = L.layerGroup().addTo(map); // Batas Kelurahan
const bahayaBanjirLayer = L.layerGroup();              // Bahaya Banjir
const titikKumpulCluster = L.markerClusterGroup({      // Cluster Titik Kumpul
    spiderfyOnMaxZoom: true,
    showCoverageOnHover: false
});

// Array global untuk indeks pencarian wilayah
window.daftarWilayah = [];

// ==========================================
// 3. MEMUAT DATA BAHAYA BANJIR
// ==========================================
function getWarnaBanjir(kelas) {
    return kelas === 'Tinggi' ? '#d7191c' :  // Merah
           kelas === 'Sedang' ? '#fdae61' :  // Oranye/Kuning
           kelas === 'Rendah' ? '#1a9641' :  // Hijau
                                '#cccccc';   // Abu-abu
}

function styleBanjir(feature) {
    return {
        fillColor: getWarnaBanjir(feature.properties.Kelas), 
        weight: 1,
        color: 'white',
        fillOpacity: 0.6, 
        interactive: false
    };
}

fetch('data/banjir.json')
    .then(response => {
        if (!response.ok) throw new Error('Gagal memuat file banjir.json');
        return response.json();
    })
    .then(data => {
        L.geoJSON(data, {
            style: styleBanjir,
            onEachFeature: function (feature, layer) {
                if (feature.properties && feature.properties.Kelas) {
                    let popupContent = `<b>Informasi Bahaya Banjir</b><br>Tingkat Bahaya: <b>${feature.properties.Kelas}</b>`;
                    layer.bindPopup(popupContent);
                }
            }
        }).addTo(bahayaBanjirLayer);
    })
    .catch(error => console.error('Error memuat data banjir:', error));

// ==========================================
// 4. MEMUAT KELURAHAN (Pre-indexing Saat Page Load)
// ==========================================
fetch('data/batas_kelurahan.json')
    .then(response => {
        if (!response.ok) throw new Error('Gagal memuat file data/batas_kelurahan.json');
        return response.json();
    })
    .then(data => {
        if (!data || !data.features) return;

        window.daftarWilayah = [];

        L.geoJSON(data, {
            style: {
                color: "#000000",
                weight: 2,
                dashArray: '8, 6',
                fillOpacity: 0.05
            },
            onEachFeature: function (feature, layer) {
                let props = feature.properties || {};
                let namaKelurahan = props.DESA || props.NAMOBJ || props.Kelurahan || props.KELURAHAN || "Kelurahan";
                let namaKecamatan = props.KECAMATAN || props.Kecamatan || props.K || "Surabaya";

                let strKel = String(namaKelurahan).trim();
                let strKec = String(namaKecamatan).trim();

                layer.bindPopup(`
                    <div style="text-align: center; font-family: sans-serif;">
                        <h3 style="margin: 0 0 4px 0; color: #333;">Kelurahan ${strKel}</h3>
                        <span style="color: #666; font-size: 0.9em;">Kecamatan ${strKec}</span>
                    </div>
                `);

                // Daftarkan langsung seluruh wilayah ke indeks pencarian saat halaman pertama dimuat
                window.daftarWilayah.push({
                    label: `Kel. ${strKel} (${strKec})`,
                    namaKelurahan: strKel.toLowerCase(),
                    namaKecamatan: strKec.toLowerCase(),
                    bounds: layer.getBounds(),
                    layer: layer
                });
            }
        }).addTo(batasKelurahanLayer);

        // Buka kunci input pencarian
        const inputSearch = document.getElementById('searchInput');
        if (inputSearch) {
            inputSearch.disabled = false;
            inputSearch.placeholder = "🔍 Cari Kecamatan / Kelurahan...";
        }
    })
    .catch(error => console.error('Error memuat kelurahan:', error));

// ==========================================
// 5. MEMUAT TITIK KUMPUL (Dengan Sanitasi Koordinat)
// ==========================================
fetch('data/titik_kumpul.json')
    .then(response => {
        if (!response.ok) throw new Error('File data/titik_kumpul.json tidak ditemukan');
        return response.json();
    })
    .then(data => {
        const features = data.features || (Array.isArray(data) ? data : []);

        features.forEach(feature => {
            if (!feature) return;

            let props = feature.properties || {};
            let lat = null;
            let lng = null;

            // 1. Ambil dari kolom Y (Lat) dan X (Lng) atribut ArcMap
            if (props.Y !== undefined && props.X !== undefined) {
                lat = parseFloat(String(props.Y).replace(',', '.'));
                lng = parseFloat(String(props.X).replace(',', '.'));
            }

            // 2. Fallback ke geometri standar GeoJSON jika atribut X/Y kosong
            if ((isNaN(lat) || isNaN(lng) || lat === null || lng === null) && feature.geometry && feature.geometry.coordinates) {
                let coords = feature.geometry.coordinates;
                if (Array.isArray(coords) && coords.length >= 2) {
                    lng = parseFloat(String(coords[0]).replace(',', '.'));
                    lat = parseFloat(String(coords[1]).replace(',', '.'));
                }
            }

            // 3. Buat marker jika koordinat valid
            if (!isNaN(lat) && !isNaN(lng) && lat !== null && lng !== null && lat !== 0 && lng !== 0) {
                let namaLokasi = props.Keterangan || "Titik Berkumpul Masyarakat";
                let kelurahan  = props.Kelurahan  || "-";
                let kecamatan  = props.Kecamatan  || "-";
                let bahaya     = props.Bahaya     || "Banjir";

                let marker = L.marker([lat, lng]);

                marker.bindPopup(`
                    <div style="font-family: 'Poppins', sans-serif; text-align: center;">
                        <h4 style="margin: 0 0 6px 0; color: #2c3e50; font-size: 14px; font-weight: 600;">${namaLokasi}</h4>
                        <span style="background: #e74c3c; color: white; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; display: inline-block; margin-bottom: 6px;">
                            Titik Berkumpul Masyarakat
                        </span>
                    </div>
                    <hr style="margin: 8px 0; border: 0; border-top: 1px solid #e0e0e0;">
                    <div style="font-size: 12px; color: #444; text-align: left; line-height: 1.6;">
                        <b>Kelurahan:</b> ${kelurahan}<br>
                        <b>Kecamatan:</b> ${kecamatan}<br>
                        <b>Potensi Bahaya:</b> ${bahaya}
                    </div>
                `);

                titikKumpulCluster.addLayer(marker);
            }
        });

        map.addLayer(titikKumpulCluster);
    })
    .catch(error => console.error('Error memuat titik kumpul:', error));

// ==========================================
// 6. MEMUAT BATAS KECAMATAN SE-SURABAYA
// ==========================================
fetch('data/BatasAdministrasi.json')
    .then(response => {
        if (!response.ok) throw new Error('Gagal memuat file BatasAdministrasi.json');
        return response.json();
    })
    .then(data => {
        L.geoJSON(data, {
            style: {
                color: "#333333",
                weight: 2,
                fillOpacity: 0
            },
            onEachFeature: function (feature, layer) {
                layer.on('click', function(e) {
                    map.fitBounds(e.target.getBounds());
                });
            }
        }).addTo(batasAdminLayer);
    })
    .catch(error => console.error('Gagal memuat batas kecamatan:', error));

// ==========================================
// 7. KONTROL LAYER & LEGENDA (RESPONSIF MOBILE)
// ==========================================
const baseMaps = {
    "Peta Dasar (OSM)": osmLayer,
    "Peta Satelit": satelitLayer
};

const overlayMaps = {
    "Batas Kecamatan (Utama)": batasAdminLayer,
    "Batas Kelurahan (Detail)": batasKelurahanLayer,
    "Bahaya Banjir": bahayaBanjirLayer,
    "Titik Berkumpul Masyarakat": titikKumpulCluster
};

// Deteksi layar HP untuk kuncupkan kontrol layer otomatis
const isMobile = window.innerWidth <= 768;

const layerControl = L.control.layers(baseMaps, overlayMaps, { 
    collapsed: isMobile 
}).addTo(map);

// Menyisipkan Legenda Ringkas & Menyamping di dalam Panel Layer Control (Mode HP)
const layerControlContainer = layerControl.getContainer().querySelector('.leaflet-control-layers-list');
if (layerControlContainer) {
    const legendSection = document.createElement('div');
    legendSection.className = 'legend-inside-layercontrol';
    legendSection.innerHTML = `
        <div style="margin-top: 6px; border-top: 1px solid #e0e0e0; padding-top: 6px;">
            <h4 style="margin: 0 0 5px 0; font-size: 11px; font-weight: 600; color: #2c3e50;">Tingkat Bahaya Banjir</h4>
            <div class="legend-items-grid">
                <div class="legend-item-inline">
                    <i style="background:#d7191c; width: 12px; height: 12px; display: inline-block; border-radius: 2px;"></i> Tinggi
                </div>
                <div class="legend-item-inline">
                    <i style="background:#fdae61; width: 12px; height: 12px; display: inline-block; border-radius: 2px;"></i> Sedang
                </div>
                <div class="legend-item-inline">
                    <i style="background:#1a9641; width: 12px; height: 12px; display: inline-block; border-radius: 2px;"></i> Rendah
                </div>
            </div>
            <div style="display: flex; align-items: center; margin-top: 4px; border-top: 1px dashed #ccc; padding-top: 4px; font-size: 10px;">
                <i style="border-bottom: 2px dashed #000; width: 14px; height: 0; display: inline-block; margin-right: 5px;"></i> Batas Kelurahan
            </div>
        </div>
    `;
    layerControlContainer.appendChild(legendSection);
}

// Inisialisasi Legenda Melayang (Tampil di Desktop, disembunyikan di HP via CSS)
const legenda = L.control({ position: 'bottomright' });

legenda.onAdd = function (map) {
    let div = L.DomUtil.create('div', 'info legend');
    let kelasBanjir = ['Tinggi', 'Sedang', 'Rendah'];
    let warnaBanjir = ['#d7191c', '#fdae61', '#1a9641'];

    div.style.backgroundColor = 'white';
    div.style.padding = '10px 15px';
    div.style.borderRadius = '5px';
    div.style.boxShadow = '0 0 15px rgba(0,0,0,0.2)';
    div.style.fontFamily = 'sans-serif';
    div.style.fontSize = '14px';
    div.style.lineHeight = '1.5';

    div.innerHTML += '<h4 style="margin: 0 0 10px 0; font-size: 15px;">Tingkat Bahaya Banjir</h4>';
    
    for (let i = 0; i < kelasBanjir.length; i++) {
        div.innerHTML +=
            '<div style="display: flex; align-items: center; margin-bottom: 5px;">' +
                '<i style="background:' + warnaBanjir[i] + '; width: 18px; height: 18px; display: inline-block; margin-right: 8px; border: 1px solid #999; border-radius: 3px; opacity: 0.7;"></i> ' +
                '<span>' + kelasBanjir[i] + '</span>' +
            '</div>';
    }
    
    div.innerHTML += 
        '<div style="display: flex; align-items: center; margin-top: 10px; border-top: 1px solid #ccc; padding-top: 10px;">' +
            '<i style="border-bottom: 2px dashed #000; width: 18px; height: 0; display: inline-block; margin-right: 8px;"></i> ' +
            '<span>Batas Kelurahan</span>' +
        '</div>';

    return div;
};

legenda.addTo(map);

// Otomatis kuncupkan (collapse) panel layer saat area peta diklik pada HP
map.on('click', function() {
    if (window.innerWidth <= 768) {
        layerControl.collapse();
    }
});

// ==========================================
// 8. LOGIKA PENCARIAN & FITUR UI (GLOBAL WINDOW)
// ==========================================

// Fungsi Toggle Tampilan Kotak Pencarian Saat Tombol Ikon 🔍 Diklik
window.toggleSearch = function() {
    const searchBox = document.getElementById('searchBox');
    const searchInput = document.getElementById('searchInput');

    if (!searchBox) return;

    if (searchBox.style.display === 'none' || searchBox.style.display === '') {
        searchBox.style.display = 'block';
        if (searchInput) searchInput.focus();
    } else {
        searchBox.style.display = 'none';
    }
};

window.pilihWilayah = function() {
    const inputElem = document.getElementById('searchInput');
    const resultsDiv = document.getElementById('searchResults');
    if (!inputElem || !resultsDiv) return;

    const val = inputElem.value.toLowerCase().trim();
    resultsDiv.innerHTML = '';

    if (val.length < 2) {
        resultsDiv.style.display = 'none';
        return;
    }

    if (!window.daftarWilayah || window.daftarWilayah.length === 0) {
        resultsDiv.innerHTML = '<div class="search-item" style="color:#e74c3c;">⏳ Data sedang dimuat, coba sesaat lagi...</div>';
        resultsDiv.style.display = 'block';
        return;
    }

    const hasilFilter = window.daftarWilayah.filter(w => 
        w.namaKelurahan.includes(val) || w.namaKecamatan.includes(val)
    );

    if (hasilFilter.length === 0) {
        resultsDiv.innerHTML = '<div class="search-item" style="color:#999;">Wilayah tidak ditemukan</div>';
        resultsDiv.style.display = 'block';
        return;
    }

    hasilFilter.slice(0, 10).forEach(item => {
        const div = document.createElement('div');
        div.className = 'search-item';
        div.innerHTML = item.label;

        div.onclick = function() {
            if (!map.hasLayer(batasKelurahanLayer)) {
                map.addLayer(batasKelurahanLayer);
            }

            if (item.bounds && item.bounds.isValid()) {
                map.flyToBounds(item.bounds, {
                    padding: [50, 50],
                    maxZoom: 15,
                    duration: 1.2
                });
            }

            setTimeout(() => {
                item.layer.openPopup();
            }, 600);

            inputElem.value = item.label;
            resultsDiv.style.display = 'none';

            // Otomatis sembunyikan kotak pencarian di HP setelah lokasi dipilih
            if (window.innerWidth <= 768) {
                const searchBox = document.getElementById('searchBox');
                if (searchBox) searchBox.style.display = 'none';
            }
        };

        resultsDiv.appendChild(div);
    });

    resultsDiv.style.display = 'block';
};

// Event listener penutup pencarian saat mengklik area di luar tombol & kotak pencarian
document.addEventListener('click', function(e) {
    const searchContainer = document.querySelector('.search-container');
    const resultsDiv = document.getElementById('searchResults');
    const searchBox = document.getElementById('searchBox');

    if (searchContainer && !searchContainer.contains(e.target)) {
        if (resultsDiv) resultsDiv.style.display = 'none';
        if (window.innerWidth <= 768 && searchBox) {
            searchBox.style.display = 'none';
        }
    }
});

// Event listener tombol Panduan Penggunaan
window.togglePanduan = function() {
    const box = document.getElementById('panduanBox');
    if (box) {
        if (box.style.display === 'none' || box.style.display === '') {
            box.style.display = 'block';
        } else {
            box.style.display = 'none';
        }
    }
};
