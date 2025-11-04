// Centralized color configuration
const GROUP_COLORS = {
  'blue': { name: 'Blue' },
  'red': { name: 'Red' },
  'yellow': { name: 'Yellow' },
  'green': { name: 'Green' },
  'orange': { name: 'Orange' },
  'grey': { name: 'Grey' },
  'purple': { name: 'Purple' },
  'cyan': { name: 'Cyan' }
};

class TabGrouper {
  constructor() {
    this.groups = new Map();
    this.defaultGroupId = null;
    this.processingQueue = [];
    this.isProcessing = false;
    this.init();
  }

  async init() {
    try {
      const data = await chrome.storage.local.get(['groups']);
      if (data.groups) {
        this.groups = new Map(Object.entries(data.groups));
      }
      await this.syncExistingGroups();
      await this.createDefaultGroup();
      await this.reassignDefaultTabs();
      this.setupListeners();
    } catch (error) {
      console.error('Extension initialization failed:', error);
    }
  }

  async syncExistingGroups() {
    try {
      const existingGroups = await chrome.tabGroups.query({});
      
      for (const browserGroup of existingGroups) {
        for (const [title, groupData] of this.groups) {
          if (browserGroup.title === groupData.title && browserGroup.color === groupData.color) {
            groupData.groupId = browserGroup.id;
            break;
          }
        }
      }
      
      await this.saveGroups();
    } catch (error) {
      console.log('Error syncing existing groups:', error.message);
    }
  }

  async createDefaultGroup() {
    try {
      // Check if default group already exists
      const groups = await chrome.tabGroups.query({});
      const existingDefault = groups.find(g => g.title === 'Tab' && g.color === 'grey');
      
      if (existingDefault) {
        this.defaultGroupId = existingDefault.id;
        return;
      }

      const tabs = await chrome.tabs.query({});
      const ungroupedTabs = tabs.filter(tab => tab.groupId === -1 && !tab.pinned);
      
      if (ungroupedTabs.length > 0) {
        this.defaultGroupId = await chrome.tabs.group({
          tabIds: ungroupedTabs.map(tab => tab.id)
        });
        await chrome.tabGroups.update(this.defaultGroupId, {
          title: 'Tab',
          color: 'grey'
        });
      }
    } catch (error) {
      console.log('Error creating default group:', error.message);
    }
  }

  async reassignDefaultTabs() {
    if (!this.defaultGroupId) return;

    try {
      const defaultTabs = await chrome.tabs.query({ groupId: this.defaultGroupId });
      
      for (const tab of defaultTabs) {
        if (tab.url && !tab.url.startsWith('chrome://') && !tab.pinned) {
          const domain = this.extractDomain(tab.url);
          const matchingGroup = this.findMatchingGroup(domain);
          
          if (matchingGroup) {
            await this.moveToGroup(tab, matchingGroup);
          }
        }
      }
    } catch (error) {
      console.log('Error reassigning default tabs:', error.message);
    }
  }

  setupListeners() {
    chrome.tabs.onCreated.addListener(tab => this.handleTabCreated(tab));
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (changeInfo.url) this.handleTabUpdated(tab);
    });
    chrome.tabs.onRemoved.addListener(() => this.cleanupEmptyGroups());
    chrome.tabGroups.onRemoved.addListener(() => this.cleanupGroupReferences());
  }

  async cleanupEmptyGroups() {
    try {
      const groups = await chrome.tabGroups.query({});
      const activeGroupIds = new Set(groups.map(g => g.id));
      
      for (const [title, groupData] of this.groups) {
        if (groupData.groupId && !activeGroupIds.has(groupData.groupId)) {
          groupData.groupId = null;
        }
      }
      await this.saveGroups();
    } catch (error) {
      console.log('Cleanup failed:', error.message);
    }
  }

  async cleanupGroupReferences() {
    // Reset group IDs that no longer exist
    for (const [title, groupData] of this.groups) {
      if (groupData.groupId) {
        try {
          await chrome.tabGroups.get(groupData.groupId);
        } catch {
          groupData.groupId = null;
        }
      }
    }
    await this.saveGroups();
  }

  async handleTabCreated(tab) {
    if (tab.url && !tab.url.startsWith('chrome://') && !tab.pinned) {
      this.queueTabOperation(() => this.groupTab(tab));
    }
  }

  async handleTabUpdated(tab) {
    if (tab.url && !tab.url.startsWith('chrome://') && !tab.pinned) {
      this.queueTabOperation(() => this.groupTab(tab));
    }
  }

  queueTabOperation(operation) {
    this.processingQueue.push(operation);
    this.processQueue();
  }

  async processQueue() {
    if (this.isProcessing || this.processingQueue.length === 0) return;
    
    this.isProcessing = true;
    while (this.processingQueue.length > 0) {
      const operation = this.processingQueue.shift();
      try {
        await operation();
        await new Promise(resolve => setTimeout(resolve, 100)); // Rate limiting
      } catch (error) {
        console.log('Queue operation failed:', error.message);
      }
    }
    this.isProcessing = false;
  }

  async groupTab(tab) {
    const domain = this.extractDomain(tab.url);
    const matchingGroup = this.findMatchingGroup(domain);

    if (matchingGroup) {
      await this.moveToGroup(tab, matchingGroup);
    } else {
      await this.moveToDefaultGroup(tab);
    }
  }

  extractDomain(url) {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  }

  findMatchingGroup(domain) {
    for (const [groupName, groupData] of this.groups) {
      for (const pattern of groupData.patterns) {
        if (this.domainMatches(domain, pattern)) {
          return groupData;
        }
      }
    }
    return null;
  }

  domainMatches(domain, pattern) {
    // Exact match
    if (domain === pattern) {
      return true;
    }
    
    // Subdomain match (e.g., "sub.example.com" matches "example.com")
    if (domain.endsWith('.' + pattern)) {
      return true;
    }
    
    // Pattern with wildcard (e.g., "*.sharepoint.com" matches "btgroupcloud.sharepoint.com")
    if (pattern.startsWith('*.')) {
      const baseDomain = pattern.slice(2); // Remove "*."
      return domain.endsWith('.' + baseDomain) || domain === baseDomain;
    }
    
    return false;
  }

  async moveToGroup(tab, groupData) {
    try {
      const existingTabs = await chrome.tabs.query({ url: tab.url });
      
      if (existingTabs.length > 1) {
        const otherTab = existingTabs.find(t => t.id !== tab.id);
        if (otherTab) {
          await chrome.tabs.remove(tab.id);
          
          // Ensure existing tab is in correct group
          if (otherTab.groupId !== groupData.groupId) {
            if (!groupData.groupId || !(await this.groupExists(groupData.groupId))) {
              groupData.groupId = await chrome.tabs.group({ tabIds: [otherTab.id] });
              await chrome.tabGroups.update(groupData.groupId, {
                title: groupData.title,
                color: groupData.color
              });
            } else {
              await chrome.tabs.group({ tabIds: [otherTab.id], groupId: groupData.groupId });
            }
          }
          
          // Reload and activate the existing tab
          await chrome.tabs.reload(otherTab.id);
          await chrome.tabs.update(otherTab.id, { active: true });
          return;
        }
      }

      if (!groupData.groupId || !(await this.groupExists(groupData.groupId))) {
        groupData.groupId = await chrome.tabs.group({ tabIds: [tab.id] });
        await chrome.tabGroups.update(groupData.groupId, {
          title: groupData.title,
          color: groupData.color
        });
        await this.saveGroups();
      } else {
        await chrome.tabs.group({ tabIds: [tab.id], groupId: groupData.groupId });
        await chrome.tabGroups.update(groupData.groupId, {
          title: groupData.title,
          color: groupData.color
        });
      }
    } catch (error) {
      console.log('Tab operation failed:', error.message);
    }
  }

  async moveToDefaultGroup(tab) {
    try {
      if (!this.defaultGroupId || !(await this.groupExists(this.defaultGroupId))) {
        await this.createDefaultGroup();
      }
      
      if (this.defaultGroupId && tab.groupId !== this.defaultGroupId) {
        await chrome.tabs.group({ tabIds: [tab.id], groupId: this.defaultGroupId });
      }
    } catch (error) {
      console.log('Default group operation failed:', error.message);
    }
  }

  async groupExists(groupId) {
    try {
      await chrome.tabGroups.get(groupId);
      return true;
    } catch {
      return false;
    }
  }

  async addGroup(title, patterns, color) {
    if (!title || !patterns || !Array.isArray(patterns) || patterns.length === 0) {
      throw new Error('Invalid group parameters');
    }
    if (!GROUP_COLORS[color]) {
      throw new Error('Invalid color');
    }
    this.groups.set(title, { title, patterns, color, groupId: null });
    await this.saveGroups();
  }

  async addPatternsToGroup(title, newPatterns) {
    if (!title || !newPatterns || !Array.isArray(newPatterns)) {
      throw new Error('Invalid parameters');
    }
    const group = this.groups.get(title);
    if (group) {
      const uniquePatterns = [...new Set([...group.patterns, ...newPatterns])];
      group.patterns = uniquePatterns;
      await this.saveGroups();
    } else {
      throw new Error('Group not found');
    }
  }

  async updateGroup(originalTitle, newTitle, patterns, color) {
    if (!originalTitle || !newTitle || !patterns || !Array.isArray(patterns) || !color) {
      throw new Error('Invalid update parameters');
    }
    if (!GROUP_COLORS[color]) {
      throw new Error('Invalid color');
    }
    const group = this.groups.get(originalTitle);
    if (group) {
      this.groups.delete(originalTitle);
      this.groups.set(newTitle, { title: newTitle, patterns, color, groupId: group.groupId });
      await this.saveGroups();
    } else {
      throw new Error('Group not found');
    }
  }

  async deleteGroup(title) {
    const group = this.groups.get(title);
    if (group && group.groupId) {
      try {
        await chrome.tabGroups.ungroup(group.groupId);
      } catch (error) {
        console.log('Error ungrouping tabs:', error.message);
      }
    }
    this.groups.delete(title);
    await this.saveGroups();
  }

  async reorganizeAllTabs() {
    const tabs = await chrome.tabs.query({});
    let keepOneDefaultTab = true;
    
    for (const tab of tabs) {
      if (tab.url && !tab.url.startsWith('chrome://') && !tab.pinned) {
        const domain = this.extractDomain(tab.url);
        const matchingGroup = this.findMatchingGroup(domain);
        
        if (matchingGroup) {
          await this.moveToGroup(tab, matchingGroup);
        } else {
          if (keepOneDefaultTab) {
            await this.moveToDefaultGroup(tab);
            keepOneDefaultTab = false;
          } else {
            await chrome.tabs.remove(tab.id);
          }
        }
      }
    }
  }

  getAvailableColors() {
    return GROUP_COLORS;
  }

  async saveGroups() {
    try {
      const groupsObj = Object.fromEntries(this.groups);
      await chrome.storage.local.set({ groups: groupsObj });
    } catch (error) {
      console.error('Failed to save groups:', error);
    }
  }

  getGroups() {
    return Array.from(this.groups.entries()).map(([name, data]) => ({
      name,
      ...data
    }));
  }
}

const tabGrouper = new TabGrouper();

// Tab search functionality
class TabSearcher {
  constructor() {
    this.matchingTabs = [];
    this.currentIndex = 0;
    this.lastQuery = '';
  }

  async searchTabs(query) {
    const tabs = await chrome.tabs.query({});
    const lowerQuery = query.toLowerCase();
    
    this.matchingTabs = tabs.filter(tab => {
      const title = (tab.title || '').toLowerCase();
      const url = (tab.url || '').toLowerCase();
      return title.includes(lowerQuery) || url.includes(lowerQuery);
    });
    
    this.lastQuery = query;
    this.currentIndex = 0;
    
    if (this.matchingTabs.length > 0) {
      await chrome.tabs.update(this.matchingTabs[0].id, { active: true });
      await chrome.windows.update(this.matchingTabs[0].windowId, { focused: true });
    }
    
    return {
      matchCount: this.matchingTabs.length,
      currentIndex: this.currentIndex
    };
  }

  async nextMatch(query) {
    if (query !== this.lastQuery) {
      return await this.searchTabs(query);
    }
    
    if (this.matchingTabs.length === 0) {
      return { matchCount: 0, currentIndex: 0 };
    }
    
    this.currentIndex = (this.currentIndex + 1) % this.matchingTabs.length;
    const tab = this.matchingTabs[this.currentIndex];
    
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    
    return {
      matchCount: this.matchingTabs.length,
      currentIndex: this.currentIndex
    };
  }
}

const tabSearcher = new TabSearcher();

// Handle keyboard command
chrome.commands.onCommand.addListener((command) => {
  if (command === 'search-tabs') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.sendMessage(tabs[0].id, { action: 'toggleSearch' });
      }
    });
  }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  try {
    if (request.action === 'searchTabs') {
      tabSearcher.searchTabs(request.query)
        .then(result => sendResponse(result))
        .catch(error => sendResponse({ matchCount: 0, currentIndex: 0 }));
      return true;
    }

    if (request.action === 'nextMatch') {
      tabSearcher.nextMatch(request.query)
        .then(result => sendResponse(result))
        .catch(error => sendResponse({ matchCount: 0, currentIndex: 0 }));
      return true;
    }

    if (request.action === 'addGroup') {
      tabGrouper.addGroup(request.title, request.patterns, request.color)
        .then(() => sendResponse({ success: true }))
        .catch(error => sendResponse({ success: false, error: error.message }));
      return true;
    }
    
    if (request.action === 'addPatternsToGroup') {
      tabGrouper.addPatternsToGroup(request.title, request.patterns)
        .then(() => sendResponse({ success: true }))
        .catch(error => sendResponse({ success: false, error: error.message }));
      return true;
    }

    if (request.action === 'updateGroup') {
      tabGrouper.updateGroup(request.originalTitle, request.newTitle, request.patterns, request.color)
        .then(() => sendResponse({ success: true }))
        .catch(error => sendResponse({ success: false, error: error.message }));
      return true;
    }

    if (request.action === 'deleteGroup') {
      tabGrouper.deleteGroup(request.title)
        .then(() => sendResponse({ success: true }))
        .catch(error => sendResponse({ success: false, error: error.message }));
      return true;
    }

    if (request.action === 'reorganizeAllTabs') {
      tabGrouper.reorganizeAllTabs()
        .then(() => sendResponse({ success: true }))
        .catch(error => sendResponse({ success: false, error: error.message }));
      return true;
    }
    
    if (request.action === 'getGroups') {
      sendResponse({ groups: tabGrouper.getGroups() });
    }

    if (request.action === 'getColors') {
      sendResponse({ colors: tabGrouper.getAvailableColors() });
    }
  } catch (error) {
    sendResponse({ success: false, error: error.message });
  }
});
