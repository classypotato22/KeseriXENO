/**
 * Input Validation Middleware
 * 
 * Provides validation functions for common input types
 * using express-validator.
 */

const { body, param, query, validationResult } = require('express-validator');

/**
 * Handle validation errors
 */
function handleValidation(req, res, next) {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({
            error: 'Validation failed',
            details: errors.array().map(e => ({
                field: e.path,
                message: e.msg
            }))
        });
    }

    next();
}

/**
 * Validate Discord ID format (17-19 digits)
 */
const validateDiscordId = param('userId')
    .trim()
    .matches(/^\d{17,19}$/)
    .withMessage('Invalid Discord ID format');

/**
 * Validate amount for balance operations
 */
const validateAmount = body('amount')
    .isInt({ min: 1, max: 1000000000 })
    .withMessage('Amount must be between 1 and 1,000,000,000');

/**
 * Validate server ID
 */
const validateServerId = param('serverId')
    .trim()
    .matches(/^\d{17,19}$/)
    .withMessage('Invalid server ID format');

/**
 * Validate pagination params
 */
const validatePagination = [
    query('limit')
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage('Limit must be between 1 and 100'),
    query('skip')
        .optional()
        .isInt({ min: 0 })
        .withMessage('Skip must be a positive number')
];

/**
 * Validate bet settings
 */
const validateBetSettings = [
    body('minBet')
        .optional()
        .isInt({ min: 0 })
        .withMessage('Min bet must be a positive number'),
    body('maxBet')
        .optional()
        .custom((value) => {
            if (value === null || value === undefined) return true;
            return Number.isInteger(value) && value > 0;
        })
        .withMessage('Max bet must be null or a positive number')
];

/**
 * Validate game toggle
 */
const validateGameToggle = [
    body('game')
        .isIn([
            'blackjack', 'slotmachine', 'roulette', 'russian',
            'doubleornothing', 'dice', 'luckyspin', 'mines',
            'duel', 'poker', 'chickenfight'
        ])
        .withMessage('Invalid game name'),
    body('enabled')
        .isBoolean()
        .withMessage('Enabled must be true or false')
];

/**
 * Sanitize string input
 */
const sanitizeString = (field) => body(field)
    .trim()
    .escape()
    .isLength({ max: 500 })
    .withMessage(`${field} must be less than 500 characters`);

module.exports = {
    handleValidation,
    validateDiscordId,
    validateAmount,
    validateServerId,
    validatePagination,
    validateBetSettings,
    validateGameToggle,
    sanitizeString
};
