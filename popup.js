class PopupManager {
  constructor() {
    this.colors = {};
    this.init();
  }

  async init() {
    await this.loadColors();
    document.getElementById('addGroup').addEventListener('click', () => this.addGroup());
    document.getElementById('actionType').addEventListener('change', () => this.toggleActionType());
    document.getElementById('reorganizeTabs').addEventListener('click', () => this.reorganizeAllTabs());
    document.getElementById('toggleGroups').addEventListener('click', () => this.toggleGroupsVisibility());
    this.populateColorDropdowns();
    this.loadGroups();
  }

  async loadColors() {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'getColors' });
      this.colors = response.colors;
    } catch (error) {
      console.error('Error loading colors:', error);
    }
  }

  populateColorDropdowns() {
    const colorOptions = Object.entries(this.colors)
      .map(([colorName, config]) => `<option value="${colorName}">${config.name}</option>`)
      .join('');
    
    document.getElementById('groupColor').innerHTML = colorOptions;
  }

  toggleActionType() {
    const actionType = document.getElementById('actionType').value;
    const existingGroupSelect = document.getElementById('existingGroupSelect');
    const newGroupTitle = document.getElementById('newGroupTitle');
    const newGroupColor = document.getElementById('newGroupColor');

    if (actionType === 'existing') {
      existingGroupSelect.style.display = 'block';
      newGroupTitle.style.display = 'none';
      newGroupColor.style.display = 'none';
      this.populateExistingGroups();
    } else {
      existingGroupSelect.style.display = 'none';
      newGroupTitle.style.display = 'block';
      newGroupColor.style.display = 'block';
    }
  }

  async populateExistingGroups() {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'getGroups' });
      const select = document.getElementById('existingGroup');
      select.innerHTML = response.groups.map(group => 
        `<option value="${group.title}">${group.title}</option>`
      ).join('');
    } catch (error) {
      console.error('Error loading groups for selection:', error);
    }
  }

  async addGroup() {
    const actionType = document.getElementById('actionType').value;
    const patterns = document.getElementById('domainPatterns').value
      .split(',')
      .map(p => p.trim().toLowerCase())
      .filter(p => p && this.isValidDomain(p));

    if (patterns.length === 0) {
      alert('Please add at least one valid domain pattern');
      return;
    }

    let title, color;

    if (actionType === 'existing') {
      title = document.getElementById('existingGroup').value;
      if (!title) {
        alert('Please select an existing group');
        return;
      }
    } else {
      title = document.getElementById('groupTitle').value.trim();
      color = document.getElementById('groupColor').value;
      if (!title || title.length > 50) {
        alert('Please enter a valid group title (max 50 characters)');
        return;
      }
      if (!color || !this.colors[color]) {
        alert('Please select a valid color');
        return;
      }
    }

    try {
      const response = await chrome.runtime.sendMessage({
        action: actionType === 'existing' ? 'addPatternsToGroup' : 'addGroup',
        title: this.sanitizeInput(title),
        patterns,
        color
      });

      if (response && !response.success) {
        alert('Error: ' + response.error);
        return;
      }

      document.getElementById('groupTitle').value = '';
      document.getElementById('domainPatterns').value = '';
      this.loadGroups();
    } catch (error) {
      alert('Error adding patterns: ' + error.message);
    }
  }

  isValidDomain(domain) {
    const domainRegex = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
    return domainRegex.test(domain) && domain.length <= 253;
  }

  sanitizeInput(input) {
    return input.replace(/[<>\"'&]/g, '').trim();
  }

  async loadGroups() {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'getGroups' });
      this.displayGroups(response.groups);
    } catch (error) {
      console.error('Error loading groups:', error);
    }
  }

  displayGroups(groups) {
    const container = document.getElementById('groupsList');
    
    if (groups.length === 0) {
      container.innerHTML = '<p style="color: #666; font-style: italic;">No groups created yet</p>';
      return;
    }

    container.innerHTML = groups.map(group => `
      <div class="group-item" data-group="${group.title}">
        <div class="group-header">
          <div class="group-title">
            ${group.title}
          </div>
          <div class="group-actions">
            <button class="edit-btn" data-action="edit" data-group="${group.title}">✏️</button>
            <button class="delete-btn" data-action="delete" data-group="${group.title}">🗑️</button>
          </div>
        </div>
        <div class="group-patterns">${group.patterns.join(', ')}</div>
        <div class="edit-form" id="edit-${group.title}" style="display: none;">
          <input type="text" id="edit-title-${group.title}" value="${group.title}" placeholder="Group Title">
          <input type="text" id="edit-patterns-${group.title}" value="${group.patterns.join(', ')}" placeholder="Domain Patterns">
          <select id="edit-color-${group.title}">
            ${Object.entries(this.colors).map(([colorName, config]) => 
              `<option value="${colorName}" ${group.color === colorName ? 'selected' : ''}>${config.name}</option>`
            ).join('')}
          </select>
          <button data-action="save" data-group="${group.title}">Save</button>
          <button data-action="cancel" data-group="${group.title}">Cancel</button>
        </div>
      </div>
    `).join('');

    // Add event listeners after HTML is created
    this.attachGroupEventListeners();
  }

  attachGroupEventListeners() {
    const container = document.getElementById('groupsList');
    
    container.addEventListener('click', (e) => {
      const action = e.target.dataset.action;
      const groupTitle = e.target.dataset.group;
      
      if (!action || !groupTitle) return;
      
      switch (action) {
        case 'edit':
          this.editGroup(groupTitle);
          break;
        case 'delete':
          this.deleteGroup(groupTitle);
          break;
        case 'save':
          this.saveEdit(groupTitle);
          break;
        case 'cancel':
          this.cancelEdit(groupTitle);
          break;
      }
    });
  }

  editGroup(groupTitle) {
    document.getElementById(`edit-${groupTitle}`).style.display = 'block';
  }

  cancelEdit(groupTitle) {
    document.getElementById(`edit-${groupTitle}`).style.display = 'none';
  }

  async saveEdit(originalTitle) {
    const newTitle = document.getElementById(`edit-title-${originalTitle}`).value.trim();
    const patterns = document.getElementById(`edit-patterns-${originalTitle}`).value
      .split(',')
      .map(p => p.trim().toLowerCase())
      .filter(p => p && this.isValidDomain(p));
    const color = document.getElementById(`edit-color-${originalTitle}`).value;

    if (!newTitle || newTitle.length > 50) {
      alert('Please enter a valid group title (max 50 characters)');
      return;
    }

    if (patterns.length === 0) {
      alert('Please add at least one valid domain pattern');
      return;
    }

    if (!color || !this.colors[color]) {
      alert('Please select a valid color');
      return;
    }

    try {
      await chrome.runtime.sendMessage({
        action: 'updateGroup',
        originalTitle,
        newTitle: this.sanitizeInput(newTitle),
        patterns,
        color
      });
      this.loadGroups();
    } catch (error) {
      alert('Error updating group: ' + error.message);
    }
  }

  async deleteGroup(groupTitle) {
    if (confirm(`Delete group "${groupTitle}"?`)) {
      try {
        await chrome.runtime.sendMessage({
          action: 'deleteGroup',
          title: groupTitle
        });
        this.loadGroups();
      } catch (error) {
        alert('Error deleting group: ' + error.message);
      }
    }
  }

  async reorganizeAllTabs() {
    try {
      await chrome.runtime.sendMessage({ action: 'reorganizeAllTabs' });
      alert('All tabs have been reorganized!');
    } catch (error) {
      alert('Error reorganizing tabs: ' + error.message);
    }
  }

  toggleGroupsVisibility() {
    const groupsList = document.getElementById('groupsList');
    const toggleButton = document.getElementById('toggleGroups');
    
    if (groupsList.style.display === 'none') {
      groupsList.style.display = 'block';
      toggleButton.textContent = 'Hide existing groups ▲';
    } else {
      groupsList.style.display = 'none';
      toggleButton.textContent = 'Show existing groups ▼';
    }
  }
}

new PopupManager();

// Remove the global assignment since we're using proper event delegation now
