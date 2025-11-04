// Tab search overlay
let searchOverlay = null;
let searchInput = null;

// Listen for messages from background script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'toggleSearch') {
    toggleSearchOverlay();
  } else if (request.action === 'closeSearch') {
    closeSearchOverlay();
  }
});

function createSearchOverlay() {
  // Create overlay container
  searchOverlay = document.createElement('div');
  searchOverlay.id = 'tab-search-overlay';
  
  // Create search box
  const searchBox = document.createElement('div');
  searchBox.id = 'tab-search-box';
  
  // Create input
  searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.id = 'tab-search-input';
  searchInput.placeholder = 'Search tabs...';
  
  // Create result counter
  const resultCounter = document.createElement('div');
  resultCounter.id = 'tab-search-counter';
  resultCounter.textContent = '';
  
  searchBox.appendChild(searchInput);
  searchBox.appendChild(resultCounter);
  searchOverlay.appendChild(searchBox);
  document.body.appendChild(searchOverlay);
  
  // Event listeners
  searchInput.addEventListener('input', handleSearchInput);
  searchInput.addEventListener('keydown', handleKeyDown);
  
  return searchOverlay;
}

function toggleSearchOverlay() {
  if (!searchOverlay) {
    createSearchOverlay();
  }
  
  if (searchOverlay.style.display === 'none') {
    searchOverlay.style.display = 'flex';
    searchInput.value = '';
    searchInput.focus();
    updateCounter('');
  } else {
    closeSearchOverlay();
  }
}

function closeSearchOverlay() {
  if (searchOverlay) {
    searchOverlay.style.display = 'none';
    searchInput.value = '';
  }
}

function handleSearchInput(e) {
  const query = e.target.value.trim();
  if (query) {
    chrome.runtime.sendMessage({ 
      action: 'searchTabs', 
      query: query 
    }, (response) => {
      if (response && response.matchCount !== undefined) {
        updateCounter(response.matchCount > 0 ? `1 of ${response.matchCount}` : 'No matches');
      }
    });
  } else {
    updateCounter('');
  }
}

function handleKeyDown(e) {
  if (e.key === 'Escape') {
    closeSearchOverlay();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const query = searchInput.value.trim();
    if (query) {
      chrome.runtime.sendMessage({ 
        action: 'nextMatch', 
        query: query 
      }, (response) => {
        if (response && response.currentIndex !== undefined && response.matchCount !== undefined) {
          updateCounter(`${response.currentIndex + 1} of ${response.matchCount}`);
        }
      });
    }
  }
}

function updateCounter(text) {
  const counter = document.getElementById('tab-search-counter');
  if (counter) {
    counter.textContent = text;
  }
}
