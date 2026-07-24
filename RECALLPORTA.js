(function() {
    // 1. Clear Existing UI & Timers
    const existingUi = document.getElementById('api-fetcher-fullscreen-ui');
    if (existingUi) existingUi.remove();
    if (window.statusPollingTimer) clearInterval(window.statusPollingTimer);

    // Local Storage Keys
    const MAPPING_STORAGE_KEY = 'stm_user_name_mapping';
    const EXTRACTED_STORAGE_KEY = 'stm_extracted_data_cache';

    function getCsrfToken() {
        const meta = document.querySelector('meta[name="csrf-token"]');
        return meta ? meta.getAttribute('content') : (window.csrfToken || "");
    }

    function getUserMapping() {
        try {
            return JSON.parse(localStorage.getItem(MAPPING_STORAGE_KEY)) || {};
        } catch(e) {
            return {};
        }
    }

    function saveUserMapping(mappingObj) {
        localStorage.setItem(MAPPING_STORAGE_KEY, JSON.stringify(mappingObj));
    }

    function saveExtractedData(dataList) {
        const serializable = dataList.map(r => ({
            ext_id: r.ext_id,
            display_id: r.display_id,
            direct_link: r.direct_link,
            quantity: r.quantity,
            assigned_to: r.assigned_to,
            is_assigned: r.is_assigned,
            status: r.status,
            vertical: r.vertical,
            floor_no: r.floor_no
        }));
        localStorage.setItem(EXTRACTED_STORAGE_KEY, JSON.stringify(serializable));
    }

    function loadExtractedData() {
        try {
            return JSON.parse(localStorage.getItem(EXTRACTED_STORAGE_KEY)) || [];
        } catch(e) {
            return [];
        }
    }

    function hasAssignedUser(val) {
        if (!val) return false;
        const cleanVal = String(val).trim();
        return cleanVal !== '' && cleanVal !== '.' && cleanVal.toLowerCase() !== 'unassigned';
    }

    // Hidden IFrame Setup
    let hiddenFrame = document.getElementById('iframe-scraper-engine');
    if (!hiddenFrame) {
        hiddenFrame = document.createElement('iframe');
        hiddenFrame.id = 'iframe-scraper-engine';
        hiddenFrame.style.cssText = 'position:fixed; top:-9999px; left:-9999px; width:1024px; height:768px; visibility:hidden;';
        document.body.appendChild(hiddenFrame);
    }

    function getElementByXPath(doc, xpath) {
        try {
            return doc.evaluate(xpath, doc, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
        } catch (e) {
            return null;
        }
    }

    function extractByExactXPath(doc) {
        doc.querySelectorAll('script, style, noscript').forEach(el => el.remove());

        let category = 'N/A';
        let floor = 'N/A';
        let status = 'N/A';

        const catXPath = "/html/body/div[3]/div[1]/div[4]/div/div[2]/table/tbody/tr[1]/td[2]";
        const catElem = getElementByXPath(doc, catXPath);
        if (catElem) {
            let fullText = catElem.textContent.trim();
            const catMatch = fullText.match(/category\s*[:\s]+\s*(.+)$/i);
            if (catMatch && catMatch[1]) {
                category = catMatch[1].replace(/\s+/g, ' ').trim();
            } else {
                const altMatch = fullText.match(/category\s*[:\s]+\s*([a-zA-Z0-9\s\-_]+)/i);
                if (altMatch && altMatch[1]) {
                    category = altMatch[1].trim();
                }
            }
        }

        const floorXPath = "/html/body/div[3]/div[1]/div[4]/div/div[2]/table/tbody/tr[1]/td[5]";
        const floorElem = getElementByXPath(doc, floorXPath);
        if (floorElem) {
            let rawFloor = floorElem.textContent.replace(/^floor_no\s*:\s*/i, '').trim();
            const digitMatch = rawFloor.match(/\d/);
            if (digitMatch) floor = digitMatch[0];
        }

        const cells = Array.from(doc.querySelectorAll('td, th, div, span'));
        for (let cell of cells) {
            const txt = cell.textContent.trim().toLowerCase();
            if (txt === 'status' || txt === 'status:') {
                let next = cell.nextElementSibling;
                if (next && next.textContent.trim() && !next.textContent.toLowerCase().includes('created at')) {
                    status = next.textContent.trim();
                    break;
                }
            }
        }

        return { status, category, floor };
    }

    function scrapePageViaIframe(url) {
        return new Promise((resolve) => {
            let handled = false;
            const timer = setTimeout(() => {
                if (!handled) {
                    handled = true;
                    resolve({ status: 'N/A', category: 'N/A', floor: 'N/A' });
                }
            }, 6000);

            hiddenFrame.onload = () => {
                if (handled) return;
                setTimeout(() => {
                    try {
                        const iframeDoc = hiddenFrame.contentDocument || hiddenFrame.contentWindow.document;
                        const result = extractByExactXPath(iframeDoc);
                        handled = true;
                        clearTimeout(timer);
                        resolve(result);
                    } catch (e) {
                        handled = true;
                        clearTimeout(timer);
                        resolve({ status: 'N/A', category: 'N/A', floor: 'N/A' });
                    }
                }, 600);
            };

            hiddenFrame.src = url;
        });
    }

    // Fullscreen UI Layout
    const container = document.createElement('div');
    container.id = 'api-fetcher-fullscreen-ui';
    container.style.cssText = `
        position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; z-index: 999999;
        background: #f1f5f9; color: #1e293b; font-family: 'Inter', 'Segoe UI', Arial, sans-serif;
        display: flex; flex-direction: column; box-sizing: border-box; overflow: hidden;
    `;

    container.innerHTML = `
        <!-- Main Top Bar Header -->
        <div style="background: linear-gradient(135deg, #1e3a8a 0%, #3b82f6 50%, #dc2626 100%); padding: 12px 24px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 15px rgba(0,0,0,0.15);">
            <div style="display: flex; align-items: center; gap: 12px; color: #ffffff;">
                <span style="font-size: 24px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.2));">⚡</span>
                <div>
                    <h2 style="margin: 0; font-size: 18px; font-weight: 800; text-shadow: 0 2px 4px rgba(0,0,0,0.2);">Recall Assign Portal</h2>
                    <p style="margin: 0; font-size: 11px; opacity: 0.9;">Status Based Actions | CSV Mapping | Persistent Cache</p>
                </div>
            </div>
            <div style="display: flex; gap: 10px; align-items: center;">
                <button id="toggle-container-btn" style="padding: 7px 14px; background: rgba(255,255,255,0.25); color: #fff; font-weight: 700; border: 1px solid rgba(255,255,255,0.5); border-radius: 6px; cursor: pointer; font-size: 11px;">👁️ Hide Controls</button>
                <button id="picked-report-btn" style="padding: 7px 14px; background: #15803d; color: #fff; font-weight: 700; border: 1px solid rgba(255,255,255,0.4); border-radius: 6px; cursor: pointer; font-size: 11px;">📊 Picked Summary Report</button>
                <button id="clear-storage-btn" style="padding: 7px 14px; background: rgba(239, 68, 68, 0.85); color: #fff; font-weight: 600; border: 1px solid rgba(255,255,255,0.4); border-radius: 6px; cursor: pointer; font-size: 11px;">🗑️ Clear LocalStorage</button>
                <button id="close-btn" style="padding: 7px 14px; background: rgba(255,255,255,0.2); backdrop-filter: blur(5px); color: #fff; font-weight: 700; border: 1px solid rgba(255,255,255,0.4); border-radius: 6px; cursor: pointer; font-size: 11px;">✕ Close</button>
            </div>
        </div>

        <div style="flex: 1; display: flex; gap: 16px; padding: 16px; overflow: hidden;">
            <!-- Left Control Panel Container (Colorized) -->
            <div id="left-control-panel" style="width: 320px; background: linear-gradient(180deg, #ffffff 0%, #f8fafc 100%); border-radius: 12px; border: 2px solid #3b82f6; padding: 16px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 10px 25px -5px rgba(59, 130, 246, 0.15); transition: all 0.3s ease;">
                <div style="background: linear-gradient(135deg, #eff6ff, #dbeafe); padding: 8px 12px; border-radius: 8px; border-left: 4px solid #2563eb;">
                    <label style="font-weight: 800; font-size: 12px; color: #1e40af;">📥 Enter Request IDs:</label>
                </div>
                
                <textarea id="id-input" rows="5" style="width: 100%; box-sizing: border-box; background: #ffffff; border: 1.5px solid #93c5fd; border-radius: 8px; padding: 8px; font-family: monospace; font-size: 12px; outline: none; box-shadow: inset 0 2px 4px rgba(0,0,0,0.02);" placeholder="SP_4529941&#10;SP_4529807"></textarea>

                <!-- Live Auto-Check Status Display Box -->
                <div id="live-poll-box" style="background: #f0fdf4; border: 1px dashed #22c55e; border-radius: 8px; padding: 8px 10px; font-size: 11px; color: #15803d; display: flex; flex-direction: column; gap: 3px;">
                    <div style="display:flex; justify-between; align-items:center; font-weight:700;">
                        <span>🔄 Sync Status (ready_to_pick):</span>
                        <span id="poll-badge" style="background: #22c55e; color: #fff; padding: 1px 6px; border-radius: 10px; font-size: 9px;">ACTIVE</span>
                    </div>
                    <div id="poll-info-text" style="font-size: 10px; color: #166534;">Waiting for next 1-min cycle...</div>
                </div>

                <div style="display: flex; flex-direction: column; gap: 8px; margin-top: auto;">
                    <button id="start-btn" style="width: 100%; padding: 10px; background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #fff; font-weight: 700; border: none; border-radius: 8px; cursor: pointer; font-size: 12px; box-shadow: 0 4px 6px rgba(37,99,235,0.2);">🚀 Start / Add Extraction</button>
                    
                    <label style="width: 100%; padding: 10px; background: linear-gradient(135deg, #4f46e5, #4338ca); color: #fff; font-weight: 700; border-radius: 8px; cursor: pointer; text-align: center; font-size: 12px; box-sizing: border-box; display: block; box-shadow: 0 4px 6px rgba(79,70,229,0.2);">
                        📤 Upload User CSV
                        <input type="file" id="csv-upload-input" accept=".csv" style="display: none;" />
                    </label>

                    <button id="export-btn" style="width: 100%; padding: 10px; background: linear-gradient(135deg, #059669, #047857); color: #fff; font-weight: 700; border: none; border-radius: 8px; cursor: pointer; display: none; font-size: 12px;">📥 Export Raw CSV</button>
                </div>

                <div id="status-log" style="background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px; font-family: monospace; font-size: 11px; color: #475569; border-left: 4px solid #3b82f6;">Ready...</div>
            </div>

            <!-- Right Results Table Container -->
            <div style="flex: 1; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
                
                <div style="padding: 10px 16px; background: #ffffff; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;">
                    <div style="display: flex; align-items: center; gap: 8px; flex: 1; min-width: 220px; max-width: 300px;">
                        <span style="font-size: 15px;">🔍</span>
                        <input id="global-search" type="text" placeholder="Global Search everywhere..." style="width: 100%; padding: 6px 10px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 12px; outline: none; background: #f8fafc;" />
                    </div>

                    <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                        <div style="font-size: 11px; font-weight: 700; color: #166534; background: #f0fdf4; border: 1px solid #bbf7d0; padding: 5px 10px; border-radius: 8px; display: flex; align-items: center; gap: 4px;">
                            📦 Picked Qty: <span id="counter-picked-qty" style="font-size: 12px; color: #15803d;">0</span>
                        </div>

                        <div style="font-size: 11px; font-weight: 700; color: #1e40af; background: #eff6ff; border: 1px solid #bfdbfe; padding: 5px 10px; border-radius: 8px; display: flex; align-items: center; gap: 4px;">
                            👤 Active LDAP: <span id="counter-active-ldap" style="font-size: 12px; color: #1d4ed8;">0</span>
                        </div>

                        <div style="font-size: 11px; font-weight: 700; color: #9a3412; background: #fff7ed; border: 1px solid #fed7aa; padding: 5px 10px; border-radius: 8px; display: flex; align-items: center; gap: 4px;">
                            ⏳ Ready to Pick Qty: <span id="counter-ready-qty" style="font-size: 12px; color: #c2410c;">0</span>
                        </div>

                        <span id="record-count" style="font-size: 11px; font-weight: 700; color: #334155; background: #f1f5f9; padding: 5px 10px; border-radius: 8px; border: 1px solid #cbd5e1;">Total: 0</span>
                    </div>
                </div>

                <div style="flex: 1; overflow: auto;">
                    <table id="main-data-table" style="width: 100%; border-collapse: collapse; text-align: left; font-size: 12px;">
                        <thead style="position: sticky; top: 0; background: #f8fafc; color: #334155; z-index: 10; border-bottom: 2px solid #e2e8f0;">
                            <tr>
                                <th style="padding: 8px;">Ext ID <br>
                                    <select class="col-filter-select" data-col="ext_id" style="width: 95%; font-size: 10px; margin-top: 2px; padding: 2px; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff;">
                                        <option value="">All Ext IDs</option>
                                    </select>
                                </th>
                                <th style="padding: 8px;">Display ID <br>
                                    <select class="col-filter-select" data-col="display_id" style="width: 95%; font-size: 10px; margin-top: 2px; padding: 2px; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff;">
                                        <option value="">All Display IDs</option>
                                    </select>
                                </th>
                                <th style="padding: 8px; text-align: center; vertical-align: top;">Qty</th>
                                <th style="padding: 8px;">Assigned To <br>
                                    <select class="col-filter-select" data-col="assigned_to" style="width: 95%; font-size: 10px; margin-top: 2px; padding: 2px; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff;">
                                        <option value="">All Users</option>
                                    </select>
                                </th>
                                <th style="padding: 8px;">Name <br>
                                    <select class="col-filter-select" data-col="assigned_name" style="width: 95%; font-size: 10px; margin-top: 2px; padding: 2px; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff;">
                                        <option value="">All Names</option>
                                    </select>
                                </th>
                                <th style="padding: 8px;">Status <br>
                                    <select class="col-filter-select" data-col="status" style="width: 95%; font-size: 10px; margin-top: 2px; padding: 2px; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff;">
                                        <option value="">All Statuses</option>
                                    </select>
                                </th>
                                <th style="padding: 8px;">Category / Vertical <br>
                                    <select class="col-filter-select" data-col="vertical" style="width: 95%; font-size: 10px; margin-top: 2px; padding: 2px; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff;">
                                        <option value="">All Categories</option>
                                    </select>
                                </th>
                                <th style="padding: 8px;">Floor No <br>
                                    <select class="col-filter-select" data-col="floor_no" style="width: 95%; font-size: 10px; margin-top: 2px; padding: 2px; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff;">
                                        <option value="">All Floors</option>
                                    </select>
                                </th>
                                <th style="padding: 8px; text-align: center; vertical-align: top;">Actions</th>
                            </tr>
                        </thead>
                        <tbody id="result-table-body">
                            <tr><td colspan="9" style="padding: 40px; text-align: center; color: #94a3b8; font-size: 13px;">Enter IDs and click Start Extraction.</td></tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <!-- Modals -->
        <div id="clear-modal" style="display: none; position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(15,23,42,0.6); backdrop-filter: blur(3px); z-index: 9999999; justify-content: center; align-items: center;">
            <div style="background: #fff; width: 400px; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.2);">
                <div style="background: linear-gradient(135deg, #1e3a8a 0%, #3b82f6 50%, #dc2626 100%); padding: 12px 18px; color: #fff;">
                    <h3 style="margin: 0; font-size: 14px; font-weight: 700;">🗑️ Clear LocalStorage Options</h3>
                </div>
                <div style="padding: 16px; display: flex; flex-direction: column; gap: 12px;">
                    <p style="margin: 0; font-size: 12px; color: #64748b;">Kya delete karna chahte hain?</p>
                    <button id="clear-csv-only-btn" style="padding: 10px; background: #ef4444; color: #fff; font-weight: 600; border: none; border-radius: 6px; cursor: pointer; text-align: left; font-size: 12px;">1. Delete Only Uploaded CSV Data</button>
                    <button id="clear-except-csv-btn" style="padding: 10px; background: #f59e0b; color: #fff; font-weight: 600; border: none; border-radius: 6px; cursor: pointer; text-align: left; font-size: 12px;">2. Delete Extracted Data (Keep CSV Data)</button>
                    <div style="display: flex; justify-content: flex-end; margin-top: 4px;">
                        <button id="clear-cancel-btn" style="padding: 6px 14px; background: #e2e8f0; color: #475569; font-weight: 600; border: none; border-radius: 6px; cursor: pointer; font-size: 12px;">Cancel</button>
                    </div>
                </div>
            </div>
        </div>

        <div id="assign-modal" style="display: none; position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(15,23,42,0.6); backdrop-filter: blur(3px); z-index: 9999999; justify-content: center; align-items: center;">
            <div style="background: #fff; width: 420px; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.25);">
                <div style="background: linear-gradient(135deg, #1e3a8a 0%, #3b82f6 50%, #dc2626 100%); padding: 14px 20px; color: #ffffff;">
                    <h3 id="modal-title" style="margin: 0; font-size: 15px; font-weight: 800; text-shadow: 0 1px 2px rgba(0,0,0,0.2);">Assign Transfer List</h3>
                </div>
                <div style="padding: 18px; display: flex; flex-direction: column; gap: 14px;">
                    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px;">
                        <div style="display: flex; justify-content: space-between; font-size: 12px;"><span style="color: #64748b; font-weight: 600;">Display ID:</span><strong id="modal-display-id" style="color: #2563eb;">-</strong></div>
                        <div style="display: flex; justify-content: space-between; font-size: 12px;"><span style="color: #64748b; font-weight: 600;">Ext Request ID:</span><strong id="modal-ext-id" style="color: #0f172a;">-</strong></div>
                        <div style="display: flex; justify-content: space-between; font-size: 12px;"><span style="color: #64748b; font-weight: 600;">Category / Vertical:</span><strong id="modal-vertical" style="color: #334155;">-</strong></div>
                        <div style="display: flex; justify-content: space-between; font-size: 12px;"><span style="color: #64748b; font-weight: 600;">Floor No:</span><strong id="modal-floor" style="color: #334155;">-</strong></div>
                    </div>
                    <div>
                        <label style="font-size: 11px; font-weight: 700; color: #475569; display: block; margin-bottom: 4px;">Assign To User ID (LDAP):</label>
                        <input id="modal-user-input" type="text" style="width: 100%; box-sizing: border-box; padding: 9px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 12px; outline: none;" placeholder="e.g. ca.4206283" />
                    </div>
                    <div style="display: flex; gap: 8px; justify-content: flex-end; margin-top: 4px;">
                        <button id="modal-cancel-btn" style="padding: 7px 14px; background: #e2e8f0; color: #475569; font-weight: 600; border: none; border-radius: 6px; cursor: pointer; font-size: 12px;">Cancel</button>
                        <button id="modal-submit-btn" style="padding: 7px 18px; background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #fff; font-weight: 700; border: none; border-radius: 6px; cursor: pointer; font-size: 12px;">Submit</button>
                    </div>
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(container);

    const log = (msg) => { document.getElementById('status-log').innerText = msg; };
    let globalExtractedData = [];
    let activeTargetRow = null;

    // Toggle Left Container Button Logic
    const toggleBtn = document.getElementById('toggle-container-btn');
    const leftPanel = document.getElementById('left-control-panel');
    let isPanelVisible = true;

    toggleBtn.onclick = () => {
        isPanelVisible = !isPanelVisible;
        if (isPanelVisible) {
            leftPanel.style.display = 'flex';
            toggleBtn.innerHTML = '👁️ Hide Controls';
            toggleBtn.style.background = 'rgba(255,255,255,0.25)';
        } else {
            leftPanel.style.display = 'none';
            toggleBtn.innerHTML = '👁️ Show Controls';
            toggleBtn.style.background = '#2563eb';
        }
    };

    function updateSummaryCounters(visibleRows) {
        let pickedQty = 0;
        let readyQty = 0;
        let activeLdapSet = new Set();

        visibleRows.forEach(r => {
            const qty = parseInt(r.quantity, 10) || 0;
            const st = (r.status || '').toLowerCase().trim();

            if (st === 'picked') pickedQty += qty;
            else if (st === 'ready_to_pick') readyQty += qty;

            if (hasAssignedUser(r.assigned_to)) {
                activeLdapSet.add(r.assigned_to.trim().toLowerCase());
            }
        });

        document.getElementById('counter-picked-qty').innerText = pickedQty;
        document.getElementById('counter-active-ldap').innerText = activeLdapSet.size;
        document.getElementById('counter-ready-qty').innerText = readyQty;
    }

    function renderActionButton(row) {
        const st = (row.status || '').toLowerCase().trim();
        if (st === 'picked' || st === 'lost') {
            return `<button disabled style="padding: 4px 10px; background: #64748b; color: #fff; border: none; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: not-allowed; opacity: 0.7;">Complete</button>`;
        }
        const isUserAssigned = hasAssignedUser(row.assigned_to);
        const btnText = isUserAssigned ? 'Re-assign' : 'Assign';
        const btnBg = isUserAssigned ? '#d97706' : '#2563eb';
        return `<button class="assign-btn" style="padding: 4px 10px; background: ${btnBg}; color: #fff; border: none; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer;">${btnText}</button>`;
    }

    function populateFilterDropdowns() {
        const userMapping = getUserMapping();
        const selectMap = {
            ext_id: { elem: document.querySelector('.col-filter-select[data-col="ext_id"]'), defaultText: 'All Ext IDs' },
            display_id: { elem: document.querySelector('.col-filter-select[data-col="display_id"]'), defaultText: 'All Display IDs' },
            assigned_to: { elem: document.querySelector('.col-filter-select[data-col="assigned_to"]'), defaultText: 'All Users' },
            assigned_name: { elem: document.querySelector('.col-filter-select[data-col="assigned_name"]'), defaultText: 'All Names' },
            status: { elem: document.querySelector('.col-filter-select[data-col="status"]'), defaultText: 'All Statuses' },
            vertical: { elem: document.querySelector('.col-filter-select[data-col="vertical"]'), defaultText: 'All Categories' },
            floor_no: { elem: document.querySelector('.col-filter-select[data-col="floor_no"]'), defaultText: 'All Floors' }
        };

        for (let key in selectMap) {
            const { elem, defaultText } = selectMap[key];
            if (!elem) continue;

            const currentSelected = elem.value;
            let uniqueValues = [];

            if (key === 'assigned_name') {
                uniqueValues = Array.from(new Set(globalExtractedData.map(item => (userMapping[item.assigned_to] || 'N/A').trim()))).filter(Boolean).sort();
            } else {
                uniqueValues = Array.from(new Set(globalExtractedData.map(item => String(item[key] || '').trim()))).filter(Boolean).sort();
            }

            elem.innerHTML = `<option value="">${defaultText}</option>`;
            uniqueValues.forEach(val => {
                const opt = document.createElement('option');
                opt.value = val;
                opt.textContent = val;
                if (val === currentSelected) opt.selected = true;
                elem.appendChild(opt);
            });
        }
    }

    function applyFilters() {
        const userMapping = getUserMapping();
        const globalSearchVal = document.getElementById('global-search').value.toLowerCase().trim();
        const colFilters = Array.from(document.querySelectorAll('.col-filter-select')).reduce((acc, select) => {
            acc[select.dataset.col] = select.value.toLowerCase().trim();
            return acc;
        }, {});

        let visibleCount = 0;
        let visibleRows = [];

        globalExtractedData.forEach(row => {
            const rowName = (userMapping[row.assigned_to] || 'N/A').toLowerCase().trim();
            const searchableRow = { ...row, assigned_name: rowName };

            let matchesGlobal = !globalSearchVal || Object.values(searchableRow).some(val => String(val).toLowerCase().includes(globalSearchVal));
            let matchesCols = true;

            for (let key in colFilters) {
                if (colFilters[key]) {
                    const checkVal = key === 'assigned_name' ? rowName : String(row[key] || '').toLowerCase().trim();
                    if (checkVal !== colFilters[key]) {
                        matchesCols = false;
                        break;
                    }
                }
            }

            if (matchesGlobal && matchesCols) {
                if (row.trElement) row.trElement.style.display = '';
                visibleCount++;
                visibleRows.push(row);
            } else {
                if (row.trElement) row.trElement.style.display = 'none';
            }
        });

        document.getElementById('record-count').innerText = `Total: ${visibleCount} / ${globalExtractedData.length}`;
        updateSummaryCounters(visibleRows);
    }

    document.getElementById('global-search').addEventListener('input', applyFilters);
    document.querySelectorAll('.col-filter-select').forEach(select => select.addEventListener('change', applyFilters));

    function renderTable() {
        const tableBody = document.getElementById('result-table-body');
        tableBody.innerHTML = '';

        if (globalExtractedData.length === 0) {
            tableBody.innerHTML = '<tr><td colspan="9" style="padding: 40px; text-align: center; color: #94a3b8; font-size: 13px;">Enter IDs and click Start Extraction.</td></tr>';
            document.getElementById('export-btn').style.display = 'none';
            updateSummaryCounters([]);
            return;
        }

        globalExtractedData.forEach(row => {
            const tr = appendRowToTable(tableBody, row);
            row.trElement = tr;
        });

        document.getElementById('export-btn').style.display = 'block';
        populateFilterDropdowns();
        applyFilters();
    }

    function appendRowToTable(tableBody, row) {
        const userMapping = getUserMapping();
        const tr = document.createElement('tr');
        tr.style.borderBottom = '1px solid #f1f5f9';

        const userName = userMapping[row.assigned_to] || 'N/A';
        const assignedText = hasAssignedUser(row.assigned_to) ? row.assigned_to : '.';

        tr.innerHTML = `
            <td style="padding: 8px; color: #2563eb; font-weight: 600;">${row.ext_id}</td>
            <td style="padding: 8px; font-weight: 700; color: #0f172a;">${row.display_id}</td>
            <td style="padding: 8px; text-align: center; font-weight: 700;">${row.quantity}</td>
            <td class="assigned-cell" style="padding: 8px; color: ${hasAssignedUser(row.assigned_to) ? '#059669' : '#94a3b8'}; font-weight: 600;">${assignedText}</td>
            <td class="name-cell" style="padding: 8px; color: #334155; font-weight: 600;">${userName}</td>
            <td class="status-cell" style="padding: 8px; color: #d97706; font-weight: 600;">${row.status}</td>
            <td class="vertical-cell" style="padding: 8px; color: #334155; font-weight: 600;">${row.vertical}</td>
            <td class="floor-cell" style="padding: 8px; color: #334155; font-weight: 600;">${row.floor_no}</td>
            <td class="action-cell" style="padding: 8px; text-align: center;">
                ${renderActionButton(row)}
            </td>
        `;

        bindAssignEvent(tr, row);
        tableBody.appendChild(tr);
        return tr;
    }

    function bindAssignEvent(tr, row) {
        const btn = tr.querySelector('.assign-btn');
        if (btn) {
            btn.onclick = () => {
                activeTargetRow = { rowData: row, trElement: tr };
                const isAssigned = hasAssignedUser(row.assigned_to);
                document.getElementById('modal-title').innerText = isAssigned ? "Re-assign Transfer List" : "Assign Transfer List";
                document.getElementById('modal-display-id').innerText = row.display_id;
                document.getElementById('modal-ext-id').innerText = row.ext_id;
                document.getElementById('modal-vertical').innerText = row.vertical;
                document.getElementById('modal-floor').innerText = row.floor_no;
                document.getElementById('modal-user-input').value = isAssigned ? row.assigned_to : '';
                document.getElementById('assign-modal').style.display = 'flex';
            };
        }
    }

    // Load Cache on Startup
    globalExtractedData = loadExtractedData();
    if (globalExtractedData.length > 0) {
        renderTable();
        log(`Restored ${globalExtractedData.length} records from local cache.`);
    }

    // ONLY ready_to_pick Background Polling Engine
    async function checkPendingStatuses() {
        const pollInfo = document.getElementById('poll-info-text');

        // STRICT LOGIC: Filter ONLY ready_to_pick status items
        const readyItems = globalExtractedData.filter(r => {
            const st = (r.status || '').toLowerCase().trim();
            return st === 'ready_to_pick';
        });

        if (readyItems.length === 0) {
            pollInfo.innerText = "No 'ready_to_pick' items to sync.";
            return;
        }

        pollInfo.innerText = `Checking ${readyItems.length} 'ready_to_pick' items...`;

        for (let i = 0; i < readyItems.length; i++) {
            const item = readyItems[i];
            pollInfo.innerText = `[${i+1}/${readyItems.length}] Checking ID: ${item.display_id}...`;

            try {
                const scrapedData = await scrapePageViaIframe(item.direct_link);
                if (scrapedData.status && scrapedData.status !== 'N/A') {
                    item.status = scrapedData.status;
                    if (item.trElement) {
                        item.trElement.querySelector('.status-cell').innerText = item.status;
                        item.trElement.querySelector('.action-cell').innerHTML = renderActionButton(item);
                        bindAssignEvent(item.trElement, item);
                    }
                }
            } catch (e) {}
        }

        saveExtractedData(globalExtractedData);
        populateFilterDropdowns();
        applyFilters();
        pollInfo.innerText = `Cycle complete at ${new Date().toLocaleTimeString()}. Waiting 1 min...`;
    }

    window.statusPollingTimer = setInterval(checkPendingStatuses, 60000);

    // Extraction Engine
    document.getElementById('start-btn').onclick = async () => {
        const rawInput = document.getElementById('id-input').value;
        const rawIdList = rawInput.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);

        if (rawIdList.length === 0) return alert("Enter Request IDs!");

        const idList = Array.from(new Set(rawIdList));
        document.getElementById('id-input').value = idList.join('\n');

        const csrfToken = getCsrfToken();
        const tableBody = document.getElementById('result-table-body');

        if (globalExtractedData.length === 0) tableBody.innerHTML = '';

        for (let i = 0; i < idList.length; i++) {
            const reqId = idList[i];
            log(`[${i+1}/${idList.length}] Fetching ${reqId}...`);

            try {
                const apiUrl = `${window.location.origin}/outbound_requests/fetch_transfer_list_details?filters%5Boutbound_request_id%5D=${encodeURIComponent(reqId)}`;
                const response = await fetch(apiUrl, {
                    headers: { 'x-csrf-token': csrfToken, 'x-requested-with': 'XMLHttpRequest' },
                    credentials: 'include'
                });

                if (response.ok) {
                    const json = await response.json();
                    const details = json.transfer_list_details || json.details || [];
                    const items = Array.isArray(details) && details.length > 0 ? details : [json];

                    for (let item of items) {
                        const dispId = item.display_id || item.id || 'N/A';

                        if (globalExtractedData.some(existing => existing.display_id === dispId)) continue;

                        const directUrl = `${window.location.origin}/transfer_list/${encodeURIComponent(dispId)}`;

                        const rowData = {
                            ext_id: reqId,
                            display_id: dispId,
                            direct_link: directUrl,
                            quantity: item.quantity || 0,
                            assigned_to: item.assigned_to || '.',
                            is_assigned: hasAssignedUser(item.assigned_to),
                            status: 'Scraping...',
                            vertical: 'Scraping...',
                            floor_no: 'Scraping...',
                            trElement: null
                        };

                        globalExtractedData.push(rowData);
                        const tr = appendRowToTable(tableBody, rowData);
                        rowData.trElement = tr;

                        populateFilterDropdowns();
                        applyFilters();

                        const scrapedData = await scrapePageViaIframe(directUrl);
                        rowData.status = scrapedData.status !== 'N/A' ? scrapedData.status : (item.status || 'N/A');
                        rowData.vertical = scrapedData.category;
                        rowData.floor_no = scrapedData.floor;

                        tr.querySelector('.status-cell').innerText = rowData.status;
                        tr.querySelector('.vertical-cell').innerText = rowData.vertical;
                        tr.querySelector('.floor-cell').innerText = rowData.floor_no;
                        tr.querySelector('.action-cell').innerHTML = renderActionButton(rowData);
                        bindAssignEvent(tr, rowData);

                        saveExtractedData(globalExtractedData);
                        populateFilterDropdowns();
                        applyFilters();
                    }
                }
            } catch (err) {
                console.error(err);
            }
        }

        log(`Finished! Processed ${globalExtractedData.length} records.`);
        if (globalExtractedData.length > 0) document.getElementById('export-btn').style.display = 'block';
    };

    // CSV Mapping
    document.getElementById('csv-upload-input').addEventListener('change', function(e) {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = function(evt) {
            const lines = evt.target.result.split(/\r\n|\n/);
            const mapping = getUserMapping();
            let count = 0;

            lines.forEach(line => {
                const cols = line.split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
                if (cols.length >= 2) {
                    const userId = cols[0];
                    const name = cols[1];
                    if (userId && name && userId.toLowerCase() !== 'assigned to' && userId.toLowerCase() !== 'user_id') {
                        mapping[userId] = name;
                        count++;
                    }
                }
            });

            saveUserMapping(mapping);
            alert(`Mapped ${count} users successfully!`);
            renderTable();
        };
        reader.readAsText(file);
    });

    // Clear Options Modal Controls
    document.getElementById('clear-storage-btn').onclick = () => document.getElementById('clear-modal').style.display = 'flex';
    document.getElementById('clear-cancel-btn').onclick = () => document.getElementById('clear-modal').style.display = 'none';

    document.getElementById('clear-csv-only-btn').onclick = () => {
        localStorage.removeItem(MAPPING_STORAGE_KEY);
        alert("Uploaded CSV Mapping cleared!");
        document.getElementById('clear-modal').style.display = 'none';
        renderTable();
    };

    document.getElementById('clear-except-csv-btn').onclick = () => {
        localStorage.removeItem(EXTRACTED_STORAGE_KEY);
        globalExtractedData = [];
        alert("Extracted Data cleared!");
        document.getElementById('clear-modal').style.display = 'none';
        renderTable();
    };

    // Assign / Re-assign Submission
    const closeModal = () => { document.getElementById('assign-modal').style.display = 'none'; };
    document.getElementById('modal-cancel-btn').onclick = closeModal;

    document.getElementById('modal-submit-btn').onclick = async () => {
        const newUserInput = document.getElementById('modal-user-input').value.trim();
        if (!newUserInput) return alert("User ID required!");

        const { rowData, trElement } = activeTargetRow;
        const targetUrl = `${window.location.origin}/transfer_list/assign_transfer_list`;

        const bodyData = new URLSearchParams();
        bodyData.append('outbound_request_id', rowData.ext_id);
        bodyData.append('assigned_to', '');
        bodyData.append('assigned_to', newUserInput);
        bodyData.append(`checked[${rowData.display_id}]`, 'true');

        try {
            const res = await fetch(targetUrl, {
                method: 'POST',
                headers: {
                    'content-type': 'application/x-www-form-urlencoded',
                    'x-csrf-token': getCsrfToken(),
                    'x-requested-with': 'XMLHttpRequest'
                },
                body: bodyData.toString(),
                credentials: 'include'
            });

            if (res.ok) {
                rowData.assigned_to = newUserInput;
                rowData.is_assigned = true;

                const userMapping = getUserMapping();
                trElement.querySelector('.assigned-cell').innerText = newUserInput;
                trElement.querySelector('.assigned-cell').style.color = '#059669';
                trElement.querySelector('.name-cell').innerText = userMapping[newUserInput] || 'N/A';
                trElement.querySelector('.action-cell').innerHTML = renderActionButton(rowData);
                bindAssignEvent(trElement, rowData);

                saveExtractedData(globalExtractedData);
                populateFilterDropdowns();
                applyFilters();
                closeModal();
            } else {
                alert("Assign failed!");
            }
        } catch (e) {
            alert("Error assigning!");
        }
    };

    // Export Raw CSV
    document.getElementById('export-btn').onclick = () => {
        if (globalExtractedData.length === 0) return alert("No data to export!");

        const userMapping = getUserMapping();
        let csvContent = "Ext Request ID,Display ID,Quantity,Assigned To,Name,Status,Category Vertical,Floor No\n";

        globalExtractedData.forEach(r => {
            const name = userMapping[r.assigned_to] || 'N/A';
            const userStr = hasAssignedUser(r.assigned_to) ? r.assigned_to : '';
            csvContent += `"${r.ext_id}","${r.display_id}","${r.quantity}","${userStr}","${name}","${r.status}","${r.vertical}","${r.floor_no}"\n`;
        });

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Transfer_Manager_Export_${Date.now()}.csv`;
        a.click();
    };

    // Download Picked Report
    document.getElementById('picked-report-btn').onclick = () => {
        if (globalExtractedData.length === 0) return alert("No data available!");

        const userMapping = getUserMapping();
        const pickedItems = globalExtractedData.filter(r => (r.status || '').toLowerCase().trim() === 'picked');

        if (pickedItems.length === 0) return alert("No 'picked' records found!");

        const userSummary = {};

        pickedItems.forEach(r => {
            const userId = hasAssignedUser(r.assigned_to) ? r.assigned_to.trim() : 'Unassigned';
            const qty = parseInt(r.quantity, 10) || 0;

            if (!userSummary[userId]) {
                userSummary[userId] = {
                    assignedTo: userId,
                    name: userId === 'Unassigned' ? 'Unassigned' : (userMapping[userId] || 'N/A'),
                    totalQty: 0,
                    displayIdCount: 0
                };
            }

            userSummary[userId].totalQty += qty;
            userSummary[userId].displayIdCount += 1;
        });

        let csvContent = "Name,Assigned To,Qty,Display ID count\n";
        Object.values(userSummary).forEach(summary => {
            csvContent += `"${summary.name}","${summary.assignedTo}","${summary.totalQty}","${summary.displayIdCount}"\n`;
        });

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Picked_Summary_Report_${Date.now()}.csv`;
        a.click();
    };

    document.getElementById('close-btn').onclick = () => {
        if (window.statusPollingTimer) clearInterval(window.statusPollingTimer);
        container.remove();
    };
})();

