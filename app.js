// 1. Tempo Configuration
const CONFIG = {
    address: "0x5837633E13c55cA5D7CE512A58C6fd025dBFe610", // Your Contract Address
    chainId: 42431,
    chainIdHex: "0xa5bf", // Hex for 42431
    rpcUrl: "https://rpc.moderato.tempo.xyz",
    explorer: "https://explore.tempo.xyz",
    name: "Tempo Testnet"
};

const ABI = [
    "function checkIn() external",
    "function getData(address) view returns (uint256, uint256)",
    "function getLeaderboard() view returns (address[], uint256[])"
];

// Elements
const ui = {
    connectBtn: document.getElementById("connectBtn"),
    checkInBtn: document.getElementById("checkInBtn"),
    status: document.getElementById("status"),
    timer: document.getElementById("timer"),
    streak: document.getElementById("streakDisplay"),
    list: document.getElementById("leaderboardList"),
    badge: document.getElementById("walletBadge")
};

let provider, signer, contract;
let timerInterval;

// 2. Connect Wallet
async function connectWallet() {
    if (!window.ethereum) return alert("Please install MetaMask!");
    
    try {
        ui.status.innerText = "Connecting...";
        await window.ethereum.request({ method: "eth_requestAccounts" });
        
        provider = new ethers.BrowserProvider(window.ethereum);
        signer = await provider.getSigner();

        // Check Network
        const network = await provider.getNetwork();
        if (Number(network.chainId) !== CONFIG.chainId) {
            ui.status.innerText = "Switching to Tempo...";
            await switchNetwork();
            // Refresh provider after switch
            provider = new ethers.BrowserProvider(window.ethereum);
            signer = await provider.getSigner();
        }

        // Setup Contract
        contract = new ethers.Contract(CONFIG.address, ABI, signer);
        const address = await signer.getAddress();
        
        // UI Update
        ui.badge.innerText = address.slice(0,6) + "..." + address.slice(-4);
        ui.badge.classList.remove("hidden");
        ui.connectBtn.classList.add("hidden");
        ui.checkInBtn.classList.remove("hidden");
        ui.status.innerText = "Ready to streak!";
        
        await loadData();
        await loadLeaderboard();

    } catch (e) {
        console.error(e);
        ui.status.innerText = "Connection Failed: " + (e.reason || e.message);
    }
}

// 3. Network Switcher
async function switchNetwork() {
    try {
        await window.ethereum.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: CONFIG.chainIdHex }]
        });
    } catch (e) {
        // Error 4902: Chain not added yet
        if (e.code === 4902) {
            await window.ethereum.request({
                method: "wallet_addEthereumChain",
                params: [{
                    chainId: CONFIG.chainIdHex,
                    chainName: CONFIG.name,
                    rpcUrls: [CONFIG.rpcUrl],
                    nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
                    blockExplorerUrls: [CONFIG.explorer]
                }]
            });
        } else throw e;
    }
}

// 4. Load User Data
async function loadData() {
    if (!contract) return;
    const address = await signer.getAddress();
    
    try {
        const [lastCheckIn, streak] = await contract.getData(address);
        ui.streak.innerText = streak.toString();

        const nextTime = (Number(lastCheckIn) + 86400) * 1000; // 24 hours later
        const now = Date.now();

        if (now >= nextTime) {
            enableButton();
        } else {
            disableButton();
            startTimer(nextTime);
        }
    } catch (e) {
        console.log("New user");
        ui.streak.innerText = "0";
        enableButton();
    }
}

// 5. Load Leaderboard
async function loadLeaderboard() {
    if (!contract) return;
    
    try {
        // Fetch raw data
        const result = await contract.getLeaderboard();
        const users = result[0]; // First array in return
        const streaks = result[1]; // Second array in return
        
        // Combine into objects
        let data = [];
        for(let i = 0; i < users.length; i++) {
            data.push({ addr: users[i], score: Number(streaks[i]) });
        }
        
        // Sort highest streak first
        data.sort((a,b) => b.score - a.score);
        ui.list.innerHTML = "";

        if (data.length === 0) {
            ui.list.innerHTML = "<li style='justify-content:center'>No streaks yet. Be first!</li>";
            return;
        }

        // Show top 5
        data.slice(0, 5).forEach((item, i) => {
            let rank = i + 1;
            let icon = rank === 1 ? "🥇" : `#${rank}`;
            let li = document.createElement("li");
            
            li.innerHTML = `
                <div style="display:flex; align-items:center; gap:8px;">
                    <span style="font-weight:bold; min-width:20px;">${icon}</span>
                    <span class="addr">${item.addr.slice(0,6)}...</span>
                </div>
                <span class="score">${item.score} 🔥</span>
            `;
            ui.list.appendChild(li);
        });
    } catch (e) {
        console.error("Leaderboard error", e);
    }
}

// 6. Timer Logic
function startTimer(target) {
    if (timerInterval) clearInterval(timerInterval);
    
    timerInterval = setInterval(() => {
        const now = Date.now();
        const diff = target - now;
        
        if (diff < 0) {
            clearInterval(timerInterval);
            enableButton();
            return;
        }
        
        const h = Math.floor(diff / 3600000);
        const m = Math.floor((diff % 3600000) / 60000);
        const s = Math.floor((diff % 60000) / 1000);
        
        ui.timer.innerText = `Wait: ${h}h ${m}m ${s}s`;
        ui.timer.style.color = "#facc15"; // Yellow
    }, 1000);
}

// 7. Helpers
function enableButton() {
    ui.checkInBtn.disabled = false;
    ui.checkInBtn.innerText = "Check In Now";
    ui.timer.innerText = "Ready!";
    ui.timer.style.color = "#10b981"; // Green
    ui.status.innerText = "Maintain your streak";
    if (timerInterval) clearInterval(timerInterval);
}

function disableButton() {
    ui.checkInBtn.disabled = true;
    ui.checkInBtn.innerText = "Cooldown Active";
    ui.status.innerText = "Come back tomorrow";
}

// 8. Action
ui.checkInBtn.onclick = async () => {
    try {
        // Double check network before sending
        const network = await provider.getNetwork();
        if (Number(network.chainId) !== CONFIG.chainId) {
            await switchNetwork();
            provider = new ethers.BrowserProvider(window.ethereum);
            signer = await provider.getSigner();
        }

        const safeContract = new ethers.Contract(CONFIG.address, ABI, signer);
        
        ui.status.innerText = "Confirming in wallet...";
        const tx = await safeContract.checkIn();
        
        ui.checkInBtn.innerText = "Processing...";
        ui.checkInBtn.disabled = true;
        
        await tx.wait();
        
        ui.status.innerText = "Streak Updated!";
        await loadData();
        await loadLeaderboard();
        
    } catch (e) {
        console.error(e);
        if (e.reason && e.reason.includes("Come back tomorrow")) {
             ui.status.innerText = "Cooldown Active";
        } else {
            ui.status.innerText = "Transaction Failed";
        }
        ui.checkInBtn.disabled = false;
        ui.checkInBtn.innerText = "Check In Now";
    }
};

ui.connectBtn.onclick = connectWallet;
